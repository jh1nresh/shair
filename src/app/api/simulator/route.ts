import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { generateId, getDb, type AffiliateRow, type CommissionRow } from '@/lib/db';
import { processStripeEvent, type StripeEventPayload } from '@/lib/processor';
import { hashIpAddress, sanitizeAffiliateCode, sanitizeEmail } from '@/lib/sanitize';
import {
  getStripeWebhookSecret,
  signStripePayload,
  verifyStripeSignature,
} from '@/lib/stripe-webhook';

/**
 * Built-in Webhook & Attribution Simulator so founders can test:
 * 1) Click (`?via=<code>`) -> 2) Paid Invoice (`invoice.paid` with real HMAC-SHA256 signature)
 * -> 3) Partial/Full Refund (`charge.refunded`) or Replay Idempotency -> 4) Self-Referral Fraud block
 * without needing live Stripe keys.
 */
export async function POST(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const db = getDb();
  const webhookSecret = getStripeWebhookSecret();

  if (action === 'click') {
    const code = sanitizeAffiliateCode(body.code);
    if (!code) {
      return NextResponse.json({ error: 'Valid affiliate code is required.' }, { status: 400 });
    }
    const affiliate = db
      .prepare('SELECT * FROM affiliates WHERE code = ?')
      .get(code) as AffiliateRow | undefined;
    if (!affiliate) {
      return NextResponse.json({ error: `Affiliate "${code}" not found.` }, { status: 404 });
    }

    const clickId = generateId('clk_sim');
    const visitorId = generateId('vis_sim');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO clicks (
        id, program_id, affiliate_id, affiliate_code, visitor_id, ip_hash,
        user_agent, referrer_url, landing_url, is_suspicious, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      clickId,
      affiliate.program_id,
      affiliate.id,
      affiliate.code,
      visitorId,
      hashIpAddress(`198.51.100.${Math.floor(Math.random() * 200) + 1}`),
      'Shair-Simulator/1.0',
      'https://x.com/demo-creator',
      `https://pulseflow.app/?via=${affiliate.code}`,
      now
    );

    return NextResponse.json({
      step: 'click',
      ok: true,
      clickId,
      visitorId,
      affiliateCode: affiliate.code,
      cookieSet: `shair_ref=${affiliate.code}; Max-Age=5184000; SameSite=Lax`,
    });
  }

  if (action === 'invoice_paid' || action === 'self_referral') {
    const code = sanitizeAffiliateCode(body.code);
    if (!code) {
      return NextResponse.json({ error: 'Valid affiliate code is required.' }, { status: 400 });
    }
    const affiliate = db
      .prepare('SELECT * FROM affiliates WHERE code = ?')
      .get(code) as AffiliateRow | undefined;
    if (!affiliate) {
      return NextResponse.json({ error: `Affiliate "${code}" not found.` }, { status: 404 });
    }

    const amountDollars = Number(body.amountDollars ?? 199);
    if (!Number.isFinite(amountDollars) || amountDollars <= 0 || amountDollars > 100_000) {
      return NextResponse.json({ error: 'Amount must be between $1 and $100,000.' }, { status: 400 });
    }
    const amountCents = Math.round(amountDollars * 100);

    const customerEmail =
      action === 'self_referral'
        ? affiliate.email
        : sanitizeEmail(body.customerEmail) || `buyer_${Date.now().toString().slice(-4)}@acme-saas.io`;

    const eventId =
      typeof body.replayEventId === 'string' && body.replayEventId.trim()
        ? body.replayEventId.trim()
        : generateId('evt_sim');
    const invoiceId = generateId('in_sim');
    const chargeId = generateId('ch_sim');
    const subId = generateId('sub_sim');
    const customerId = generateId('cus_sim');

    const payload: StripeEventPayload = {
      id: eventId,
      type: 'invoice.paid',
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: invoiceId,
          charge: chargeId,
          subscription: subId,
          customer: customerId,
          customer_email: customerEmail,
          amount_paid: amountCents,
          currency: 'usd',
          metadata: {
            shair_referral: code,
          },
        },
      },
    };

    const rawBody = JSON.stringify(payload);
    const sigHeader = signStripePayload(rawBody, webhookSecret);
    const verified = verifyStripeSignature({
      rawBody,
      signatureHeader: sigHeader,
      webhookSecret,
    });
    if (!verified.valid) {
      return NextResponse.json({ error: 'Internal signature verification failed.' }, { status: 500 });
    }

    const result = processStripeEvent(payload);
    return NextResponse.json({
      step: action,
      ok: true,
      stripeSignature: `${sigHeader.slice(0, 38)}...`,
      signatureVerified: true,
      eventId,
      invoiceId,
      chargeId,
      customerEmail,
      amountCents,
      result,
    });
  }

  if (action === 'refund') {
    const commissionId = typeof body.commissionId === 'string' ? body.commissionId.trim() : '';
    const commission = (
      commissionId
        ? db.prepare('SELECT * FROM commissions WHERE id = ?').get(commissionId)
        : db
            .prepare(
              `SELECT * FROM commissions
               WHERE status IN ('pending', 'approved')
                 AND (commission_cents - clawed_back_cents) > 0
                 AND stripe_charge_id IS NOT NULL
               ORDER BY created_at DESC LIMIT 1`
            )
            .get()
    ) as CommissionRow | undefined;

    if (!commission || !commission.stripe_charge_id) {
      return NextResponse.json(
        { error: 'No refundable active commission found. Simulate a paid invoice first.' },
        { status: 404 }
      );
    }

    const refundPercent = Number(body.refundPercent ?? 50);
    if (!Number.isFinite(refundPercent) || refundPercent <= 0 || refundPercent > 100) {
      return NextResponse.json({ error: 'Refund percent must be between 1 and 100.' }, { status: 400 });
    }

    const additionalRefundCents = Math.max(
      1,
      Math.round((commission.gross_amount_cents * refundPercent) / 100)
    );
    const cumulativeRefunded = Math.min(
      commission.gross_amount_cents,
      commission.refunded_gross_cents + additionalRefundCents
    );

    const eventId = generateId('evt_sim_ref');
    const payload: StripeEventPayload = {
      id: eventId,
      type: 'charge.refunded',
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: commission.stripe_charge_id,
          invoice: commission.stripe_invoice_id,
          amount: commission.gross_amount_cents,
          amount_refunded: cumulativeRefunded,
          currency: commission.currency,
        },
      },
    };

    const rawBody = JSON.stringify(payload);
    const sigHeader = signStripePayload(rawBody, webhookSecret);
    const verified = verifyStripeSignature({
      rawBody,
      signatureHeader: sigHeader,
      webhookSecret,
    });
    if (!verified.valid) {
      return NextResponse.json({ error: 'Signature verification failed.' }, { status: 500 });
    }

    const result = processStripeEvent(payload);
    return NextResponse.json({
      step: 'refund',
      ok: true,
      stripeSignature: `${sigHeader.slice(0, 38)}...`,
      signatureVerified: true,
      eventId,
      chargeId: commission.stripe_charge_id,
      cumulativeRefundedCents: cumulativeRefunded,
      result,
    });
  }

  return NextResponse.json(
    { error: 'Unsupported simulator action. Use: click | invoice_paid | refund | self_referral' },
    { status: 400 }
  );
}
