import {
  calculateCommissionCents,
  calculateProportionalClawbackCents,
} from './commission';
import {
  generateId,
  getDb,
  type AffiliateRow,
  type CommissionRow,
  type ProgramRow,
} from './db';
import { evaluateAttributionFraud } from './fraud';
import { sanitizeAffiliateCode, sanitizeEmail } from './sanitize';

export interface StripeEventPayload {
  id: string;
  type: string;
  created?: number;
  data: {
    object: Record<string, unknown>;
  };
}

export interface ProcessWebhookResult {
  status: 'processed' | 'duplicate' | 'ignored' | 'blocked';
  eventId: string;
  eventType: string;
  commissionId?: string;
  commissionCents?: number;
  clawbackDeltaCents?: number;
  fraudDecision?: 'clean' | 'flagged' | 'blocked';
  fraudFlags?: string[];
  reason?: string;
}

function asString(val: unknown): string | null {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function asNonNegativeInt(val: unknown): number {
  if (typeof val === 'number' && Number.isSafeInteger(val) && val >= 0) {
    return val;
  }
  return 0;
}

function extractReferralCode(obj: Record<string, unknown>): string | null {
  const metadata = (obj.metadata ?? {}) as Record<string, unknown>;
  const subDetails = (obj.subscription_details ?? {}) as Record<string, unknown>;
  const subMeta = (subDetails.metadata ?? {}) as Record<string, unknown>;

  const candidates = [
    obj.client_reference_id,
    metadata.shair_referral,
    metadata.via,
    metadata.referral_code,
    subMeta.shair_referral,
    subMeta.via,
  ];

  for (const c of candidates) {
    const clean = sanitizeAffiliateCode(c);
    if (clean) return clean;
  }
  return null;
}

function extractCustomerEmail(obj: Record<string, unknown>): string | null {
  const custDetails = (obj.customer_details ?? {}) as Record<string, unknown>;
  const billingDetails = (obj.billing_details ?? {}) as Record<string, unknown>;

  const candidates = [
    obj.customer_email,
    custDetails.email,
    billingDetails.email,
    obj.receipt_email,
  ];

  for (const c of candidates) {
    const clean = sanitizeEmail(c);
    if (clean) return clean;
  }
  return null;
}

function recordFraudEvents(
  programId: string | null,
  affiliateId: string | null,
  flags: Array<{ code: string; severity: string; message: string }>,
  metadata: Record<string, unknown>
): void {
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO fraud_events (id, program_id, affiliate_id, event_type, severity, reason, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const flag of flags) {
    stmt.run(
      generateId('frd'),
      programId,
      affiliateId,
      flag.code,
      flag.severity,
      flag.message,
      JSON.stringify(metadata),
      now
    );
  }
}

/**
 * Processes a verified Stripe event inside an atomic SQLite transaction with strict event-ID idempotency.
 */
export function processStripeEvent(event: StripeEventPayload): ProcessWebhookResult {
  if (!event || typeof event.id !== 'string' || !event.id.trim()) {
    throw new Error('Invalid Stripe event: missing id');
  }
  const db = getDb();
  const now = new Date().toISOString();
  const obj = event.data?.object ?? {};

  const tx = db.transaction((): ProcessWebhookResult => {
    // 1. Strict Event-ID Idempotency Gate (atomic PRIMARY KEY insert)
    const insertRes = db
      .prepare(
        `INSERT OR IGNORE INTO webhook_events (stripe_event_id, event_type, processed_at, status, summary_json)
         VALUES (?, ?, ?, 'processing', '{}')`
      )
      .run(event.id, event.type, now);

    if (insertRes.changes === 0) {
      return {
        status: 'duplicate',
        eventId: event.id,
        eventType: event.type,
        reason: 'Event ID already processed (idempotent no-op).',
      };
    }

    const finalizeEvent = (result: ProcessWebhookResult): ProcessWebhookResult => {
      db.prepare(
        `UPDATE webhook_events SET status = ?, summary_json = ? WHERE stripe_event_id = ?`
      ).run(result.status, JSON.stringify(result), event.id);
      return result;
    };

    // 2. Commission Creation Events: checkout.session.completed | invoice.paid
    if (event.type === 'checkout.session.completed' || event.type === 'invoice.paid') {
      const grossAmountCents =
        event.type === 'checkout.session.completed'
          ? asNonNegativeInt(obj.amount_total)
          : asNonNegativeInt(obj.amount_paid ?? obj.total);

      const stripeCustomerId = asString(obj.customer);
      const customerEmail = extractCustomerEmail(obj);
      const stripeInvoiceId =
        event.type === 'invoice.paid' ? asString(obj.id) : asString(obj.invoice);
      const stripeChargeId = asString(obj.charge);
      const stripeSubscriptionId = asString(obj.subscription);
      const currency = (asString(obj.currency) || 'usd').toLowerCase();
      const customerIpHash = asString((obj.metadata as Record<string, unknown> | undefined)?.shair_ip_hash);

      // Deduplicate by invoice ID (prevents checkout.session.completed + invoice.paid double-crediting same invoice)
      if (stripeInvoiceId) {
        const existingForInvoice = db
          .prepare('SELECT id FROM commissions WHERE stripe_invoice_id = ?')
          .get(stripeInvoiceId) as { id: string } | undefined;
        if (existingForInvoice) {
          return finalizeEvent({
            status: 'duplicate',
            eventId: event.id,
            eventType: event.type,
            commissionId: existingForInvoice.id,
            reason: `Invoice ${stripeInvoiceId} already credited.`,
          });
        }
      }

      // Resolve affiliate by explicit referral code or prior customer referral attribution
      const referralCode = extractReferralCode(obj);
      let affiliate: AffiliateRow | undefined;
      let existingReferralId: string | null = null;

      if (referralCode) {
        affiliate = db
          .prepare('SELECT * FROM affiliates WHERE code = ?')
          .get(referralCode) as AffiliateRow | undefined;
      }

      if (!affiliate && (stripeCustomerId || customerEmail)) {
        const priorRef = db
          .prepare(
            `SELECT r.id, r.affiliate_id FROM referrals r
             WHERE (r.stripe_customer_id IS NOT NULL AND r.stripe_customer_id = ?)
                OR (r.customer_email IS NOT NULL AND r.customer_email = ?)
             ORDER BY r.created_at ASC LIMIT 1`
          )
          .get(stripeCustomerId ?? '__none__', customerEmail ?? '__none__') as
          | { id: string; affiliate_id: string }
          | undefined;

        if (priorRef) {
          existingReferralId = priorRef.id;
          affiliate = db
            .prepare('SELECT * FROM affiliates WHERE id = ?')
            .get(priorRef.affiliate_id) as AffiliateRow | undefined;
        }
      }

      // If neither code nor prior referral matched
      if (!affiliate) {
        if (referralCode) {
          // Explicit code was supplied but invalid -> log fraud event
          const fraudEval = evaluateAttributionFraud({
            affiliate: null,
            customerEmail,
            customerIpHash,
            blockSameDomain: true,
          });
          recordFraudEvents(null, null, fraudEval.flags, {
            referralCode,
            customerEmail,
            stripeEventId: event.id,
          });
          return finalizeEvent({
            status: 'blocked',
            eventId: event.id,
            eventType: event.type,
            fraudDecision: 'blocked',
            fraudFlags: fraudEval.flags.map((f) => f.code),
            reason: `Unknown referral code "${referralCode}".`,
          });
        }

        return finalizeEvent({
          status: 'ignored',
          eventId: event.id,
          eventType: event.type,
          reason: 'No affiliate referral associated with payment.',
        });
      }

      const program = db
        .prepare('SELECT * FROM programs WHERE id = ?')
        .get(affiliate.program_id) as ProgramRow | undefined;

      if (!program || program.status !== 'active') {
        return finalizeEvent({
          status: 'ignored',
          eventId: event.id,
          eventType: event.type,
          reason: 'Affiliate program is paused or unavailable.',
        });
      }

      // Check recent IP click velocity if IP hash provided
      let recentClicksFromSameIp = 0;
      if (customerIpHash) {
        const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString();
        const row = db
          .prepare(
            `SELECT COUNT(*) as c FROM clicks WHERE ip_hash = ? AND created_at >= ?`
          )
          .get(customerIpHash, tenMinAgo) as { c: number };
        recentClicksFromSameIp = row.c;
      }

      // Anti-Fraud Evaluation
      const fraudEval = evaluateAttributionFraud({
        affiliate,
        customerEmail,
        customerIpHash,
        blockSameDomain: program.block_same_domain === 1,
        recentClicksFromSameIp,
      });

      if (fraudEval.flags.length > 0) {
        recordFraudEvents(program.id, affiliate.id, fraudEval.flags, {
          stripeEventId: event.id,
          customerEmail,
          affiliateCode: affiliate.code,
          grossAmountCents,
        });
      }

      if (!fraudEval.allowed) {
        return finalizeEvent({
          status: 'blocked',
          eventId: event.id,
          eventType: event.type,
          fraudDecision: 'blocked',
          fraudFlags: fraudEval.flags.map((f) => f.code),
          reason: fraudEval.flags[0]?.message || 'Blocked by anti-fraud policy.',
        });
      }

      // Enforce recurring duration window (e.g., 12 months max)
      if (program.recurring_months !== null && stripeSubscriptionId) {
        const priorCount = db
          .prepare(
            `SELECT COUNT(*) as c FROM commissions
             WHERE stripe_subscription_id = ? AND status NOT IN ('blocked', 'reversed')`
          )
          .get(stripeSubscriptionId) as { c: number };

        if (priorCount.c >= program.recurring_months) {
          return finalizeEvent({
            status: 'ignored',
            eventId: event.id,
            eventType: event.type,
            reason: `Recurring commission window (${program.recurring_months} payments) completed for subscription ${stripeSubscriptionId}.`,
          });
        }
      }

      // Upsert or reuse referral record
      let referralId = existingReferralId;
      if (!referralId) {
        const existingRef = db
          .prepare(
            `SELECT id FROM referrals
             WHERE affiliate_id = ?
               AND ((stripe_customer_id IS NOT NULL AND stripe_customer_id = ?)
                 OR (customer_email IS NOT NULL AND customer_email = ?))
             LIMIT 1`
          )
          .get(
            affiliate.id,
            stripeCustomerId ?? '__none__',
            customerEmail ?? '__none__'
          ) as { id: string } | undefined;

        if (existingRef) {
          referralId = existingRef.id;
          db.prepare(
            `UPDATE referrals SET stripe_customer_id = COALESCE(stripe_customer_id, ?),
              customer_email = COALESCE(customer_email, ?),
              status = CASE WHEN ? = 'flagged' THEN 'flagged' ELSE 'converted' END
             WHERE id = ?`
          ).run(stripeCustomerId, customerEmail, fraudEval.decision, referralId);
        } else {
          referralId = generateId('ref');
          db.prepare(
            `INSERT INTO referrals (id, program_id, affiliate_id, visitor_id, stripe_customer_id, customer_email, status, created_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`
          ).run(
            referralId,
            program.id,
            affiliate.id,
            stripeCustomerId,
            customerEmail,
            fraudEval.decision === 'flagged' ? 'flagged' : 'converted',
            now
          );
        }
      }

      if (grossAmountCents === 0) {
        return finalizeEvent({
          status: 'ignored',
          eventId: event.id,
          eventType: event.type,
          reason: 'Zero-dollar checkout/invoice recorded referral without commission.',
        });
      }

      // Exact integer-cent commission calculation
      const commissionCents = calculateCommissionCents({
        grossAmountCents,
        commissionType: program.commission_type,
        commissionBps: program.commission_bps,
        fixedCommissionCents: program.fixed_commission_cents,
      });

      const commissionId = generateId('com');
      const commissionStatus = fraudEval.decision === 'flagged' ? 'flagged' : 'pending';

      db.prepare(
        `INSERT INTO commissions (
          id, program_id, affiliate_id, referral_id, stripe_event_id, stripe_invoice_id,
          stripe_charge_id, stripe_subscription_id, customer_email, currency,
          gross_amount_cents, commission_cents, clawed_back_cents, refunded_gross_cents,
          status, fraud_flags_json, payout_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, NULL, ?, ?)`
      ).run(
        commissionId,
        program.id,
        affiliate.id,
        referralId,
        event.id,
        stripeInvoiceId,
        stripeChargeId,
        stripeSubscriptionId,
        customerEmail,
        currency,
        grossAmountCents,
        commissionCents,
        commissionStatus,
        JSON.stringify(fraudEval.flags),
        now,
        now
      );

      return finalizeEvent({
        status: 'processed',
        eventId: event.id,
        eventType: event.type,
        commissionId,
        commissionCents,
        fraudDecision: fraudEval.decision,
        fraudFlags: fraudEval.flags.map((f) => f.code),
      });
    }

    // 3. Refund Clawback Event: charge.refunded
    if (event.type === 'charge.refunded') {
      const chargeId = asString(obj.id);
      const invoiceId = asString(obj.invoice);

      const commission = db
        .prepare(
          `SELECT * FROM commissions
           WHERE (stripe_charge_id IS NOT NULL AND stripe_charge_id = ?)
              OR (stripe_invoice_id IS NOT NULL AND stripe_invoice_id = ?)
           LIMIT 1`
        )
        .get(chargeId ?? '__none__', invoiceId ?? '__none__') as CommissionRow | undefined;

      if (!commission) {
        return finalizeEvent({
          status: 'ignored',
          eventId: event.id,
          eventType: event.type,
          reason: 'No matching commission found for refunded charge.',
        });
      }

      const cumulativeRefunded =
        obj.amount_refunded !== undefined
          ? asNonNegativeInt(obj.amount_refunded)
          : commission.gross_amount_cents;

      const clawback = calculateProportionalClawbackCents({
        originalGrossCents: commission.gross_amount_cents,
        originalCommissionCents: commission.commission_cents,
        alreadyClawedBackCents: commission.clawed_back_cents,
        cumulativeRefundedGrossCents: cumulativeRefunded,
      });

      const nextStatus = clawback.isFullyReversed ? 'reversed' : commission.status;
      const clampedRefundedGross = Math.min(
        commission.gross_amount_cents,
        Math.max(commission.refunded_gross_cents, cumulativeRefunded)
      );

      db.prepare(
        `UPDATE commissions
         SET clawed_back_cents = ?,
             refunded_gross_cents = ?,
             status = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        clawback.newTotalClawedBackCents,
        clampedRefundedGross,
        nextStatus,
        now,
        commission.id
      );

      return finalizeEvent({
        status: 'processed',
        eventId: event.id,
        eventType: event.type,
        commissionId: commission.id,
        clawbackDeltaCents: clawback.deltaClawbackCents,
      });
    }

    // 4. Voided Invoice Event: invoice.voided
    if (event.type === 'invoice.voided') {
      const invoiceId = asString(obj.id);
      const commission = db
        .prepare('SELECT * FROM commissions WHERE stripe_invoice_id = ? LIMIT 1')
        .get(invoiceId ?? '__none__') as CommissionRow | undefined;

      if (!commission) {
        return finalizeEvent({
          status: 'ignored',
          eventId: event.id,
          eventType: event.type,
          reason: 'No matching commission found for voided invoice.',
        });
      }

      const clawback = calculateProportionalClawbackCents({
        originalGrossCents: commission.gross_amount_cents,
        originalCommissionCents: commission.commission_cents,
        alreadyClawedBackCents: commission.clawed_back_cents,
        cumulativeRefundedGrossCents: commission.gross_amount_cents,
      });

      db.prepare(
        `UPDATE commissions
         SET clawed_back_cents = ?,
             refunded_gross_cents = ?,
             status = 'reversed',
             updated_at = ?
         WHERE id = ?`
      ).run(
        clawback.newTotalClawedBackCents,
        commission.gross_amount_cents,
        now,
        commission.id
      );

      return finalizeEvent({
        status: 'processed',
        eventId: event.id,
        eventType: event.type,
        commissionId: commission.id,
        clawbackDeltaCents: clawback.deltaClawbackCents,
      });
    }

    return finalizeEvent({
      status: 'ignored',
      eventId: event.id,
      eventType: event.type,
      reason: `Unhandled Stripe event type: ${event.type}`,
    });
  });

  return tx();
}
