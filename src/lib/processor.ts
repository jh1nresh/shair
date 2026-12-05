import { calculateCommissionCents, calculateProportionalClawbackCents } from './commission';
import { generateId, getDb, stmt, type AffiliateRow, type CommissionRow, type ProgramRow } from './db';
import { evaluateAttributionFraud } from './fraud';
import { sanitizeAffiliateCode, sanitizeEmail } from './sanitize';

export interface StripeEventPayload {
  id: string;
  type: string;
  created?: number;
  data: { object: Record<string, unknown> };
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

const asString = (v: unknown) => (typeof v === 'string' && v.trim().length > 0 ? v.trim() : null);
const asNonNegInt = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);

function extractReferralCode(obj: Record<string, unknown>): string | null {
  const m = (obj.metadata ?? {}) as Record<string, unknown>;
  const sm = ((obj.subscription_details ?? {}) as Record<string, unknown>).metadata as Record<string, unknown> | undefined;
  for (const c of [obj.client_reference_id, m.shair_referral, m.via, m.referral_code, sm?.shair_referral, sm?.via]) {
    const clean = sanitizeAffiliateCode(c);
    if (clean) return clean;
  }
  return null;
}

function extractCustomerEmail(obj: Record<string, unknown>): string | null {
  const cd = (obj.customer_details ?? {}) as Record<string, unknown>;
  const bd = (obj.billing_details ?? {}) as Record<string, unknown>;
  for (const c of [obj.customer_email, cd.email, bd.email, obj.receipt_email]) {
    const clean = sanitizeEmail(c);
    if (clean) return clean;
  }
  return null;
}

function recordFraud(
  programId: string | null,
  affiliateId: string | null,
  flags: Array<{ code: string; severity: string; message: string }>,
  metadata: Record<string, unknown>,
  now: string
): void {
  const ins = stmt(getDb(), `INSERT INTO fraud_events (id,program_id,affiliate_id,event_type,severity,reason,metadata_json,created_at) VALUES (?,?,?,?,?,?,?,?)`);
  const json = JSON.stringify(metadata);
  for (const f of flags) ins.run(generateId('frd'), programId, affiliateId, f.code, f.severity, f.message, json, now);
}

export function processStripeEvent(event: StripeEventPayload): ProcessWebhookResult {
  if (!event || typeof event.id !== 'string' || !event.id.trim()) {
    throw new Error('Invalid Stripe event: missing id');
  }
  const db = getDb();
  const now = new Date().toISOString();
  const obj = event.data?.object ?? {};

  return db.transaction((): ProcessWebhookResult => {
    if (stmt(db, 'SELECT 1 FROM webhook_events WHERE stripe_event_id = ?').get(event.id)) {
      return { status: 'duplicate', eventId: event.id, eventType: event.type, reason: 'Event ID already processed (idempotent no-op).' };
    }

    const done = (fields: Omit<ProcessWebhookResult, 'eventId' | 'eventType'>): ProcessWebhookResult => {
      const result: ProcessWebhookResult = { eventId: event.id, eventType: event.type, ...fields };
      stmt(db, `INSERT INTO webhook_events (stripe_event_id,event_type,processed_at,status,summary_json) VALUES (?,?,?,?,?)`).run(
        event.id, event.type, now, result.status, JSON.stringify(result)
      );
      return result;
    };

    if (event.type === 'checkout.session.completed' || event.type === 'invoice.paid') {
      const grossAmountCents = event.type === 'checkout.session.completed' ? asNonNegInt(obj.amount_total) : asNonNegInt(obj.amount_paid ?? obj.total);
      const stripeCustomerId = asString(obj.customer);
      const customerEmail = extractCustomerEmail(obj);
      const stripeInvoiceId = event.type === 'invoice.paid' ? asString(obj.id) : asString(obj.invoice);
      const stripeChargeId = asString(obj.charge);
      const stripeSubscriptionId = asString(obj.subscription);
      const currency = (asString(obj.currency) || 'usd').toLowerCase();
      const customerIpHash = asString((obj.metadata as Record<string, unknown> | undefined)?.shair_ip_hash);

      if (stripeInvoiceId) {
        const existing = stmt(db, 'SELECT id FROM commissions WHERE stripe_invoice_id = ?').get(stripeInvoiceId) as { id: string } | undefined;
        if (existing) return done({ status: 'duplicate', commissionId: existing.id, reason: `Invoice ${stripeInvoiceId} already credited.` });
      }

      const referralCode = extractReferralCode(obj);
      let affiliate = referralCode ? (stmt(db, 'SELECT * FROM affiliates WHERE code = ?').get(referralCode) as AffiliateRow | undefined) : undefined;
      let existingRefId: string | null = null;

      if (!affiliate && (stripeCustomerId || customerEmail)) {
        const priorRef = stmt(
          db,
          `SELECT id, affiliate_id FROM referrals WHERE (stripe_customer_id IS NOT NULL AND stripe_customer_id = ?) OR (customer_email IS NOT NULL AND customer_email = ?) ORDER BY created_at ASC LIMIT 1`
        ).get(stripeCustomerId ?? '__none__', customerEmail ?? '__none__') as { id: string; affiliate_id: string } | undefined;
        if (priorRef) {
          existingRefId = priorRef.id;
          affiliate = stmt(db, 'SELECT * FROM affiliates WHERE id = ?').get(priorRef.affiliate_id) as AffiliateRow | undefined;
        }
      }

      if (!affiliate) {
        if (referralCode) {
          const fe = evaluateAttributionFraud({ affiliate: null, customerEmail, customerIpHash, blockSameDomain: true });
          recordFraud(null, null, fe.flags, { referralCode, customerEmail, stripeEventId: event.id }, now);
          return done({ status: 'blocked', fraudDecision: 'blocked', fraudFlags: fe.flags.map((f) => f.code), reason: `Unknown referral code "${referralCode}".` });
        }
        return done({ status: 'ignored', reason: 'No affiliate referral associated with payment.' });
      }

      const program = stmt(db, 'SELECT * FROM programs WHERE id = ?').get(affiliate.program_id) as ProgramRow | undefined;
      if (!program || program.status !== 'active') return done({ status: 'ignored', reason: 'Affiliate program is paused or unavailable.' });

      const recentClicksFromSameIp = customerIpHash
        ? (stmt(db, 'SELECT COUNT(*) as c FROM clicks WHERE ip_hash = ? AND created_at >= ?').get(customerIpHash, new Date(Date.now() - 10 * 60_000).toISOString()) as { c: number }).c
        : 0;

      const fraudEval = evaluateAttributionFraud({ affiliate, customerEmail, customerIpHash, blockSameDomain: program.block_same_domain === 1, recentClicksFromSameIp });
      if (fraudEval.flags.length > 0) {
        recordFraud(program.id, affiliate.id, fraudEval.flags, { stripeEventId: event.id, customerEmail, affiliateCode: affiliate.code, grossAmountCents }, now);
      }
      if (!fraudEval.allowed) {
        return done({ status: 'blocked', fraudDecision: 'blocked', fraudFlags: fraudEval.flags.map((f) => f.code), reason: fraudEval.flags[0]?.message || 'Blocked by anti-fraud policy.' });
      }

      if (program.recurring_months !== null && stripeSubscriptionId) {
        const prior = stmt(db, `SELECT COUNT(*) as c FROM commissions WHERE stripe_subscription_id = ? AND status NOT IN ('blocked','reversed')`).get(stripeSubscriptionId) as { c: number };
        if (prior.c >= program.recurring_months) {
          return done({ status: 'ignored', reason: `Recurring commission window (${program.recurring_months} payments) completed for subscription ${stripeSubscriptionId}.` });
        }
      }

      let referralId = existingRefId;
      if (!referralId) {
        const refRow = stmt(
          db,
          `SELECT id FROM referrals WHERE affiliate_id = ? AND ((stripe_customer_id IS NOT NULL AND stripe_customer_id = ?) OR (customer_email IS NOT NULL AND customer_email = ?)) LIMIT 1`
        ).get(affiliate.id, stripeCustomerId ?? '__none__', customerEmail ?? '__none__') as { id: string } | undefined;
        if (refRow) {
          referralId = refRow.id;
          stmt(db, `UPDATE referrals SET stripe_customer_id = COALESCE(stripe_customer_id, ?), customer_email = COALESCE(customer_email, ?), status = CASE WHEN ? = 'flagged' THEN 'flagged' ELSE 'converted' END WHERE id = ?`).run(
            stripeCustomerId, customerEmail, fraudEval.decision, referralId
          );
        } else {
          referralId = generateId('ref');
          stmt(db, `INSERT INTO referrals (id,program_id,affiliate_id,visitor_id,stripe_customer_id,customer_email,status,created_at) VALUES (?,?,?,NULL,?,?,?,?)`).run(
            referralId, program.id, affiliate.id, stripeCustomerId, customerEmail, fraudEval.decision === 'flagged' ? 'flagged' : 'converted', now
          );
        }
      }

      if (grossAmountCents === 0) return done({ status: 'ignored', reason: 'Zero-dollar checkout/invoice recorded referral without commission.' });

      const commissionCents = calculateCommissionCents({
        grossAmountCents,
        commissionType: program.commission_type,
        commissionBps: program.commission_bps,
        fixedCommissionCents: program.fixed_commission_cents,
      });

      let initialClawedBack = 0;
      let initialRefundedGross = 0;
      let commissionStatus: CommissionRow['status'] = fraudEval.decision === 'flagged' ? 'flagged' : 'pending';
      let matchedPending: Array<{ stripe_event_id: string }> = [];

      if ((stripeChargeId || stripeInvoiceId) && (stmt(db, 'SELECT pending_refund_count as c FROM kpi_rollup WHERE id = 1').get() as { c: number }).c > 0) {
        const pendingRows = stmt(
          db,
          `SELECT stripe_event_id, amount_refunded_cents, is_void FROM pending_refunds WHERE applied_commission_id IS NULL AND ((stripe_charge_id IS NOT NULL AND stripe_charge_id = ?) OR (stripe_invoice_id IS NOT NULL AND stripe_invoice_id = ?))`
        ).all(stripeChargeId ?? '__none__', stripeInvoiceId ?? '__none__') as Array<{ stripe_event_id: string; amount_refunded_cents: number | null; is_void: number }>;

        if (pendingRows.length > 0) {
          matchedPending = pendingRows;
          const full = pendingRows.some((r) => r.is_void === 1 || r.amount_refunded_cents === null);
          const maxRefund = full ? grossAmountCents : Math.min(grossAmountCents, Math.max(...pendingRows.map((r) => r.amount_refunded_cents ?? 0)));
          const cb = calculateProportionalClawbackCents({ originalGrossCents: grossAmountCents, originalCommissionCents: commissionCents, alreadyClawedBackCents: 0, cumulativeRefundedGrossCents: maxRefund });
          initialClawedBack = cb.newTotalClawedBackCents;
          initialRefundedGross = maxRefund;
          if (cb.isFullyReversed || full) commissionStatus = 'reversed';
        }
      }

      const commissionId = generateId('com');
      stmt(
        db,
        `INSERT INTO commissions (id,program_id,affiliate_id,referral_id,stripe_event_id,stripe_invoice_id,stripe_charge_id,stripe_subscription_id,customer_email,currency,gross_amount_cents,commission_cents,clawed_back_cents,refunded_gross_cents,status,fraud_flags_json,payout_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,?)`
      ).run(
        commissionId, program.id, affiliate.id, referralId, event.id, stripeInvoiceId, stripeChargeId, stripeSubscriptionId,
        customerEmail, currency, grossAmountCents, commissionCents, initialClawedBack, initialRefundedGross,
        commissionStatus, JSON.stringify(fraudEval.flags), now, now
      );

      for (const pr of matchedPending) {
        stmt(db, 'UPDATE pending_refunds SET applied_commission_id = ? WHERE stripe_event_id = ?').run(commissionId, pr.stripe_event_id);
      }

      return done({
        status: 'processed',
        commissionId,
        commissionCents,
        clawbackDeltaCents: initialClawedBack > 0 ? initialClawedBack : undefined,
        fraudDecision: fraudEval.decision,
        fraudFlags: fraudEval.flags.map((f) => f.code),
      });
    }

    if (event.type === 'charge.refunded' || event.type === 'invoice.voided') {
      const isVoid = event.type === 'invoice.voided';
      const chargeId = isVoid ? null : asString(obj.id);
      const invoiceId = isVoid ? asString(obj.id) : asString(obj.invoice);
      const commission = ((chargeId ? stmt(db, 'SELECT * FROM commissions WHERE stripe_charge_id = ? LIMIT 1').get(chargeId) : undefined) ??
        (invoiceId ? stmt(db, 'SELECT * FROM commissions WHERE stripe_invoice_id = ? LIMIT 1').get(invoiceId) : undefined)) as CommissionRow | undefined;

      if (!commission) {
        if (chargeId || invoiceId) {
          const amt = isVoid || obj.amount_refunded === undefined ? null : asNonNegInt(obj.amount_refunded);
          stmt(db, `INSERT OR IGNORE INTO pending_refunds (stripe_event_id,stripe_charge_id,stripe_invoice_id,amount_refunded_cents,is_void,applied_commission_id,created_at) VALUES (?,?,?,?,?,NULL,?)`).run(
            event.id, chargeId, invoiceId, amt, isVoid ? 1 : 0, now
          );
        }
        return done({ status: 'ignored', reason: 'No matching commission yet; buffered for out-of-order reconciliation.' });
      }

      const cumulativeRefunded = isVoid || obj.amount_refunded === undefined ? commission.gross_amount_cents : asNonNegInt(obj.amount_refunded);
      const clawback = calculateProportionalClawbackCents({
        originalGrossCents: commission.gross_amount_cents,
        originalCommissionCents: commission.commission_cents,
        alreadyClawedBackCents: commission.clawed_back_cents,
        cumulativeRefundedGrossCents: cumulativeRefunded,
      });
      const nextStatus = isVoid || clawback.isFullyReversed ? 'reversed' : commission.status;
      const clampedGross = isVoid ? commission.gross_amount_cents : Math.min(commission.gross_amount_cents, Math.max(commission.refunded_gross_cents, cumulativeRefunded));

      stmt(db, `UPDATE commissions SET clawed_back_cents = ?, refunded_gross_cents = ?, status = ?, updated_at = ? WHERE id = ?`).run(
        clawback.newTotalClawedBackCents, clampedGross, nextStatus, now, commission.id
      );

      return done({ status: 'processed', commissionId: commission.id, clawbackDeltaCents: clawback.deltaClawbackCents });
    }

    return done({ status: 'ignored', reason: `Unhandled Stripe event type: ${event.type}` });
  }).immediate();
}
