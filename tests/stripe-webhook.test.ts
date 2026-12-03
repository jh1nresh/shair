import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as stripeWebhookPost } from '@/app/api/webhooks/stripe/route';
import { initTestDb } from '@/lib/db';
import {
  getStripeWebhookSecret,
  signStripePayload,
  verifyStripeSignature,
} from '@/lib/stripe-webhook';

function makeSignedRequest(bodyObj: unknown, opts?: { secret?: string; timestamp?: number; rawOverride?: string }) {
  const rawBody = opts?.rawOverride ?? JSON.stringify(bodyObj);
  const secret = opts?.secret ?? getStripeWebhookSecret();
  const sig = signStripePayload(rawBody, secret, opts?.timestamp);
  return new NextRequest('http://localhost:3104/api/webhooks/stripe', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'stripe-signature': sig,
    },
    body: rawBody,
  });
}

describe('Stripe HMAC-SHA256 webhook verification & replay idempotency', () => {
  beforeEach(() => {
    initTestDb(true); // clean in-memory seeded DB
  });

  it('verifies authentic HMAC-SHA256 signatures and rejects tampered/expired/wrong-secret payloads', () => {
    const secret = 'whsec_test_secret_12345';
    const now = 1_750_000_000;
    const body = JSON.stringify({ id: 'evt_1', type: 'invoice.paid' });
    const validSig = signStripePayload(body, secret, now);

    expect(
      verifyStripeSignature({ rawBody: body, signatureHeader: validSig, webhookSecret: secret, nowSeconds: now }).valid
    ).toBe(true);

    // Tampered payload
    expect(
      verifyStripeSignature({
        rawBody: `${body} `,
        signatureHeader: validSig,
        webhookSecret: secret,
        nowSeconds: now,
      }).valid
    ).toBe(false);

    // Wrong secret
    expect(
      verifyStripeSignature({
        rawBody: body,
        signatureHeader: validSig,
        webhookSecret: 'whsec_wrong_secret',
        nowSeconds: now,
      }).valid
    ).toBe(false);

    // Replay timestamp older than 300s
    expect(
      verifyStripeSignature({
        rawBody: body,
        signatureHeader: signStripePayload(body, secret, now - 301),
        webhookSecret: secret,
        nowSeconds: now,
      }).valid
    ).toBe(false);

    // Future timestamp > 300s
    expect(
      verifyStripeSignature({
        rawBody: body,
        signatureHeader: signStripePayload(body, secret, now + 301),
        webhookSecret: secret,
        nowSeconds: now,
      }).valid
    ).toBe(false);

    // Missing header
    expect(
      verifyStripeSignature({ rawBody: body, signatureHeader: null, webhookSecret: secret, nowSeconds: now }).valid
    ).toBe(false);
  });

  it('rejects unsigned or forged webhook requests with HTTP 400', async () => {
    const req = new NextRequest('http://localhost:3104/api/webhooks/stripe', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': 't=1750000000,v1=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
      },
      body: JSON.stringify({ id: 'evt_forged', type: 'invoice.paid', data: { object: {} } }),
    });

    const res = await stripeWebhookPost(req);
    expect(res.status).toBe(400);
  });

  it('enforces strict event-ID idempotency on invoice.paid and charge.refunded replays', async () => {
    const db = initTestDb(true);

    const invoiceEvent = {
      id: 'evt_idemp_invoice_001',
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_idemp_001',
          charge: 'ch_idemp_001',
          subscription: 'sub_idemp_001',
          customer: 'cus_idemp_001',
          customer_email: 'buyer@freshcompany.io',
          amount_paid: 20000, // $200.00 -> 30% = $60.00 (6000 cents)
          currency: 'usd',
          metadata: { shair_referral: 'sarah' },
        },
      },
    };

    // First delivery creates commission
    const res1 = await stripeWebhookPost(makeSignedRequest(invoiceEvent));
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.result.status).toBe('processed');
    expect(json1.result.commissionCents).toBe(6000);

    // Exact replay of SAME event ID MUST be a no-op
    const res2 = await stripeWebhookPost(makeSignedRequest(invoiceEvent));
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.result.status).toBe('duplicate');

    const countRows = db
      .prepare('SELECT COUNT(*) as c FROM commissions WHERE stripe_invoice_id = ?')
      .get('in_idemp_001') as { c: number };
    expect(countRows.c).toBe(1);

    // Partial 50% refund -> claws back 3000 cents ($30.00)
    const partialRefundEvent = {
      id: 'evt_idemp_refund_001',
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_idemp_001',
          invoice: 'in_idemp_001',
          amount: 20000,
          amount_refunded: 10000,
          currency: 'usd',
        },
      },
    };

    const refRes1 = await stripeWebhookPost(makeSignedRequest(partialRefundEvent));
    expect(refRes1.status).toBe(200);
    const refJson1 = await refRes1.json();
    expect(refJson1.result.status).toBe('processed');
    expect(refJson1.result.clawbackDeltaCents).toBe(3000);

    // Replaying same refund event ID is a strict no-op
    const refRes2 = await stripeWebhookPost(makeSignedRequest(partialRefundEvent));
    const refJson2 = await refRes2.json();
    expect(refJson2.result.status).toBe('duplicate');

    // Remaining 50% refund (cumulative = 20000) reverses commission completely
    const fullRefundEvent = {
      id: 'evt_idemp_refund_002',
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_idemp_001',
          invoice: 'in_idemp_001',
          amount: 20000,
          amount_refunded: 20000,
          currency: 'usd',
        },
      },
    };
    const refRes3 = await stripeWebhookPost(makeSignedRequest(fullRefundEvent));
    const refJson3 = await refRes3.json();
    expect(refJson3.result.clawbackDeltaCents).toBe(3000);

    const comm = db
      .prepare('SELECT commission_cents, clawed_back_cents, status FROM commissions WHERE stripe_invoice_id = ?')
      .get('in_idemp_001') as { commission_cents: number; clawed_back_cents: number; status: string };
    expect(comm.commission_cents).toBe(6000);
    expect(comm.clawed_back_cents).toBe(6000);
    expect(comm.status).toBe('reversed');
  });

  it('prevents double-crediting when both checkout.session.completed and invoice.paid fire for the same invoice', async () => {
    const db = initTestDb(true);

    const checkoutEvt = {
      id: 'evt_checkout_dup_01',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_01',
          invoice: 'in_shared_001',
          subscription: 'sub_shared_001',
          customer: 'cus_shared_001',
          customer_details: { email: 'alice@sharedco.io' },
          amount_total: 10000,
          currency: 'usd',
          client_reference_id: 'sarah',
        },
      },
    };

    const invoiceEvt = {
      id: 'evt_invoice_dup_02',
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_shared_001',
          subscription: 'sub_shared_001',
          customer: 'cus_shared_001',
          customer_email: 'alice@sharedco.io',
          amount_paid: 10000,
          currency: 'usd',
          metadata: { shair_referral: 'sarah' },
        },
      },
    };

    const r1 = await stripeWebhookPost(makeSignedRequest(checkoutEvt));
    const j1 = await r1.json();
    expect(j1.result.status).toBe('processed');
    expect(j1.result.commissionCents).toBe(3000);

    const r2 = await stripeWebhookPost(makeSignedRequest(invoiceEvt));
    const j2 = await r2.json();
    expect(j2.result.status).toBe('duplicate');

    const total = db
      .prepare('SELECT COUNT(*) as c FROM commissions WHERE stripe_invoice_id = ?')
      .get('in_shared_001') as { c: number };
    expect(total.c).toBe(1);
  });
});
