import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { generateId, getDb, stmt, type AffiliateRow, type CommissionRow } from '@/lib/db';
import { processStripeEvent, type StripeEventPayload } from '@/lib/processor';
import { hashIpAddress, sanitizeAffiliateCode, sanitizeEmail } from '@/lib/sanitize';
import { getStripeWebhookSecret, signStripePayload, verifyStripeSignature } from '@/lib/stripe-webhook';

function signAndDispatch(payload: StripeEventPayload) {
  const secret = getStripeWebhookSecret();
  const rawBody = JSON.stringify(payload);
  const sigHeader = signStripePayload(rawBody, secret);
  if (!verifyStripeSignature({ rawBody, signatureHeader: sigHeader, webhookSecret: secret }).valid) {
    return null;
  }
  return { sigHeader, result: processStripeEvent(payload) };
}

export async function POST(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const db = getDb();

  if (action === 'click' || action === 'invoice_paid' || action === 'self_referral') {
    const code = sanitizeAffiliateCode(body.code);
    if (!code) return NextResponse.json({ error: 'Valid affiliate code is required.' }, { status: 400 });
    const affiliate = stmt(db, 'SELECT * FROM affiliates WHERE code = ?').get(code) as
      | AffiliateRow
      | undefined;
    if (!affiliate) return NextResponse.json({ error: `Affiliate "${code}" not found.` }, { status: 404 });

    if (action === 'click') {
      const clickId = generateId('clk_sim');
      const visitorId = generateId('vis_sim');
      stmt(
        db,
        `INSERT INTO clicks (
          id, program_id, affiliate_id, affiliate_code, visitor_id, ip_hash,
          user_agent, referrer_url, landing_url, is_suspicious, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'Shair-Simulator/1.0', 'https://x.com/demo-creator', ?, 0, ?)`
      ).run(
        clickId,
        affiliate.program_id,
        affiliate.id,
        affiliate.code,
        visitorId,
        hashIpAddress(`198.51.100.${Math.floor(Math.random() * 200) + 1}`),
        `https://pulseflow.app/?via=${affiliate.code}`,
        new Date().toISOString()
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

    const dispatched = signAndDispatch({
      id: eventId,
      type: 'invoice.paid',
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: invoiceId,
          charge: chargeId,
          subscription: generateId('sub_sim'),
          customer: generateId('cus_sim'),
          customer_email: customerEmail,
          amount_paid: amountCents,
          currency: 'usd',
          metadata: { shair_referral: code },
        },
      },
    });
    if (!dispatched) return NextResponse.json({ error: 'Internal signature verification failed.' }, { status: 500 });

    return NextResponse.json({
      step: action,
      ok: true,
      stripeSignature: `${dispatched.sigHeader.slice(0, 38)}...`,
      signatureVerified: true,
      eventId,
      invoiceId,
      chargeId,
      customerEmail,
      amountCents,
      result: dispatched.result,
    });
  }

  if (action === 'refund') {
    const commissionId = typeof body.commissionId === 'string' ? body.commissionId.trim() : '';
    const commission = (
      commissionId
        ? stmt(db, 'SELECT * FROM commissions WHERE id = ?').get(commissionId)
        : stmt(
            db,
            `SELECT * FROM commissions
             WHERE status IN ('pending', 'approved')
               AND (commission_cents - clawed_back_cents) > 0
               AND stripe_charge_id IS NOT NULL
             ORDER BY created_at DESC LIMIT 1`
          ).get()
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

    const additionalRefundCents = Math.max(1, Math.round((commission.gross_amount_cents * refundPercent) / 100));
    const cumulativeRefunded = Math.min(
      commission.gross_amount_cents,
      commission.refunded_gross_cents + additionalRefundCents
    );
    const eventId = generateId('evt_sim_ref');

    const dispatched = signAndDispatch({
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
    });
    if (!dispatched) return NextResponse.json({ error: 'Signature verification failed.' }, { status: 500 });

    return NextResponse.json({
      step: 'refund',
      ok: true,
      stripeSignature: `${dispatched.sigHeader.slice(0, 38)}...`,
      signatureVerified: true,
      eventId,
      chargeId: commission.stripe_charge_id,
      cumulativeRefundedCents: cumulativeRefunded,
      result: dispatched.result,
    });
  }

  return NextResponse.json(
    { error: 'Unsupported simulator action. Use: click | invoice_paid | refund | self_referral' },
    { status: 400 }
  );
}
