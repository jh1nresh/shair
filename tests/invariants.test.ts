import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as overviewGet } from '@/app/api/dashboard/overview/route';
import { PATCH as commissionPatch } from '@/app/api/commissions/[id]/route';
import { POST as payoutsPost } from '@/app/api/payouts/route';
import { GET as portalGet } from '@/app/api/portal/[code]/route';
import { PATCH as programPatch, DELETE as programDelete } from '@/app/api/programs/[id]/route';
import { GET as shairScriptGet } from '@/app/shair.js/route';
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  createPartnerSessionToken,
} from '@/lib/auth';
import {
  calculateCommissionCents,
  calculateProportionalClawbackCents,
} from '@/lib/commission';
import { buildPayoutsCsv } from '@/lib/csv';
import { generateId, getDb, hashApiKey, initTestDb } from '@/lib/db';
import { evaluateAttributionFraud } from '@/lib/fraud';
import { processStripeEvent } from '@/lib/processor';
import {
  canonicalizeEmail,
  escapeCsvCell,
  sanitizeAffiliateCode,
  sanitizeCookieToken,
  sanitizeHttpUrl,
  sanitizeProgramSlug,
} from '@/lib/sanitize';
import { signStripePayload, verifyStripeSignature } from '@/lib/stripe-webhook';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Property tests & formal invariant proofs (git log bug sweep + counterexamples)', () => {
  beforeEach(() => {
    initTestDb(true);
  });

  it('Property: conservation of cents across 1,000 random non-monotonic, over-refund, and MAX_SAFE_INTEGER trials', () => {
    const rand = mulberry32(424242);

    // Counterexample 1A: invalid runtime commissionType must throw RangeError
    expect(() =>
      calculateCommissionCents({
        grossAmountCents: 10000,
        commissionType: 'bogus' as 'percentage',
        commissionBps: 3000,
      })
    ).toThrow(RangeError);

    // Extreme BigInt boundary: Number.MAX_SAFE_INTEGER without precision loss or overflow
    const maxComm = calculateCommissionCents({
      grossAmountCents: Number.MAX_SAFE_INTEGER,
      commissionType: 'percentage',
      commissionBps: 3333,
    });
    expect(Number.isSafeInteger(maxComm)).toBe(true);
    expect(maxComm).toBeGreaterThan(0);
    expect(maxComm).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER);

    for (let trial = 0; trial < 1000; trial++) {
      const gross = Math.floor(rand() * 100_000_000) + 1;
      const bps = Math.floor(rand() * 10001);
      const isFixed = trial % 7 === 0;
      const comm = calculateCommissionCents({
        grossAmountCents: gross,
        commissionType: isFixed ? 'fixed' : 'percentage',
        commissionBps: bps,
        fixedCommissionCents: isFixed ? Math.floor(rand() * 50_000) : undefined,
      });

      expect(Number.isSafeInteger(comm)).toBe(true);
      expect(comm).toBeGreaterThanOrEqual(0);
      if (!isFixed) expect(comm).toBeLessThanOrEqual(gross);

      let alreadyClawed = 0;
      let sumDelta = 0;
      let maxSeenRefund = 0;
      const steps = Math.floor(rand() * 6) + 2;

      for (let s = 0; s < steps; s++) {
        // Intentionally inject out-of-order (smaller) and over-refund (> gross) values
        const refund =
          s === steps - 1
            ? gross + Math.floor(rand() * 5000) // over-refund
            : Math.floor(rand() * Math.floor(gross * 1.2));
        maxSeenRefund = Math.max(maxSeenRefund, refund);

        const res = calculateProportionalClawbackCents({
          originalGrossCents: gross,
          originalCommissionCents: comm,
          alreadyClawedBackCents: alreadyClawed,
          cumulativeRefundedGrossCents: refund,
        });

        expect(res.deltaClawbackCents).toBeGreaterThanOrEqual(0);
        expect(res.newTotalClawedBackCents).toBeGreaterThanOrEqual(alreadyClawed);
        expect(res.newTotalClawedBackCents).toBeLessThanOrEqual(comm);
        expect(res.remainingCommissionCents).toBe(comm - res.newTotalClawedBackCents);
        expect(res.remainingCommissionCents).toBeGreaterThanOrEqual(0);

        alreadyClawed = res.newTotalClawedBackCents;
        sumDelta += res.deltaClawbackCents;
      }

      // Final over-refund MUST reverse 100% of original commission cleanly
      expect(alreadyClawed).toBe(comm);
      expect(sumDelta).toBe(comm);
    }
  });

  it('Property: Stripe HMAC-SHA256 verification & ±300s replay boundary across 300 randomized trials', () => {
    const rand = mulberry32(990011);
    for (let i = 0; i < 300; i++) {
      const secret = `whsec_${Math.floor(rand() * 1e9)}`;
      const now = 1_750_000_000 + Math.floor(rand() * 100_000);
      const body = JSON.stringify({ id: `evt_${i}`, amount: Math.floor(rand() * 1e7) });
      const skew = Math.floor(rand() * 800) - 400; // [-400, +399]
      const ts = now + skew;
      const sig = signStripePayload(body, secret, ts);

      const res = verifyStripeSignature({ rawBody: body, signatureHeader: sig, webhookSecret: secret, nowSeconds: now });
      expect(res.valid).toBe(Math.abs(skew) <= 300);

      // Multi-v1 header with a bogus v1 followed by the real v1 must still succeed when inside window
      if (Math.abs(skew) <= 300) {
        const realV1 = sig.split('v1=')[1];
        const multi = `t=${ts},v1=${'0'.repeat(64)},v1=${realV1}`;
        expect(
          verifyStripeSignature({ rawBody: body, signatureHeader: multi, webhookSecret: secret, nowSeconds: now }).valid
        ).toBe(true);

        // Single-byte body mutation must always fail
        expect(
          verifyStripeSignature({
            rawBody: `${body}.`,
            signatureHeader: sig,
            webhookSecret: secret,
            nowSeconds: now,
          }).valid
        ).toBe(false);
      }
    }
  });

  it('Invariant: out-of-order charge.refunded / invoice.voided arriving BEFORE invoice.paid reconciles identically', () => {
    const db = getDb();

    // 1. Out-of-order partial refund BEFORE invoice.paid
    const earlyRefund = processStripeEvent({
      id: 'evt_ooo_ref_1',
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_ooo_1',
          invoice: 'in_ooo_1',
          amount: 20000,
          amount_refunded: 10000, // 50% refund arrives first
          currency: 'usd',
        },
      },
    });
    expect(earlyRefund.status).toBe('ignored');

    // Now invoice.paid arrives later
    const lateInvoice = processStripeEvent({
      id: 'evt_ooo_inv_1',
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_ooo_1',
          charge: 'ch_ooo_1',
          subscription: 'sub_ooo_1',
          customer: 'cus_ooo_1',
          customer_email: 'ooo@freshcorp.io',
          amount_paid: 20000, // 30% -> 6000c, minus 50% refund -> 3000c clawed back
          currency: 'usd',
          metadata: { shair_referral: 'sarah' },
        },
      },
    });
    expect(lateInvoice.status).toBe('processed');
    expect(lateInvoice.commissionCents).toBe(6000);
    expect(lateInvoice.clawbackDeltaCents).toBe(3000);

    const row1 = db
      .prepare('SELECT commission_cents, clawed_back_cents, refunded_gross_cents, status FROM commissions WHERE stripe_invoice_id = ?')
      .get('in_ooo_1') as { commission_cents: number; clawed_back_cents: number; refunded_gross_cents: number; status: string };
    expect(row1).toEqual({
      commission_cents: 6000,
      clawed_back_cents: 3000,
      refunded_gross_cents: 10000,
      status: 'pending',
    });

    // Smaller stale refund arriving later must NEVER un-claw back
    const staleRefund = processStripeEvent({
      id: 'evt_ooo_ref_stale',
      type: 'charge.refunded',
      data: {
        object: { id: 'ch_ooo_1', invoice: 'in_ooo_1', amount: 20000, amount_refunded: 4000 },
      },
    });
    expect(staleRefund.clawbackDeltaCents).toBe(0);

    // Over-refund exceeding invoice gross clamps cleanly to 100%
    const overRefund = processStripeEvent({
      id: 'evt_ooo_ref_over',
      type: 'charge.refunded',
      data: {
        object: { id: 'ch_ooo_1', invoice: 'in_ooo_1', amount: 20000, amount_refunded: 999999 },
      },
    });
    expect(overRefund.clawbackDeltaCents).toBe(3000);
    const row1After = db
      .prepare('SELECT clawed_back_cents, refunded_gross_cents, status FROM commissions WHERE stripe_invoice_id = ?')
      .get('in_ooo_1') as { clawed_back_cents: number; refunded_gross_cents: number; status: string };
    expect(row1After).toEqual({ clawed_back_cents: 6000, refunded_gross_cents: 20000, status: 'reversed' });

    // 2. Out-of-order invoice.voided arriving BEFORE invoice.paid
    processStripeEvent({
      id: 'evt_ooo_void_2',
      type: 'invoice.voided',
      data: { object: { id: 'in_ooo_2' } },
    });
    const lateInvoice2 = processStripeEvent({
      id: 'evt_ooo_inv_2',
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_ooo_2',
          charge: 'ch_ooo_2',
          customer: 'cus_ooo_2',
          customer_email: 'ooo2@freshcorp.io',
          amount_paid: 10000,
          currency: 'usd',
          metadata: { shair_referral: 'sarah' },
        },
      },
    });
    expect(lateInvoice2.clawbackDeltaCents).toBe(3000);
    const row2 = db
      .prepare('SELECT clawed_back_cents, status FROM commissions WHERE stripe_invoice_id = ?')
      .get('in_ooo_2') as { clawed_back_cents: number; status: string };
    expect(row2).toEqual({ clawed_back_cents: 3000, status: 'reversed' });
  });

  it('Property: anti-fraud totality across 300 randomized email aliases, domains, statuses, and IP spikes', () => {
    const rand = mulberry32(771122);
    const inactiveStatuses = ['pending', 'paused', 'blocked', 'suspended'];
    const publicDomains = ['gmail.com', 'googlemail.com', 'pm.me', 'icloud.com', 'outlook.com', 'duck.com'];

    // Counterexample 3A: leading '+' addresses must NOT collide with each other
    expect(canonicalizeEmail('+alpha@acme.io')).not.toBe(canonicalizeEmail('+beta@acme.io'));

    for (let i = 0; i < 300; i++) {
      const baseUser = `creator${i}`;
      const tag = `promo${Math.floor(rand() * 9999)}`;

      // Gmail/Googlemail dot + case + alias equivalence MUST always block
      const dotted = baseUser.split('').join('.');
      const gRes = evaluateAttributionFraud({
        affiliate: { id: `a_${i}`, code: `c${i}`, email: `${baseUser}@gmail.com`, status: 'active' },
        customerEmail: `${dotted.toUpperCase()}+${tag}@GOOGLEMAIL.COM`,
        blockSameDomain: true,
      });
      expect(gRes.allowed).toBe(false);
      expect(gRes.decision).toBe('blocked');

      // Inactive affiliates MUST ALWAYS be blocked regardless of clean email
      const badStatus = inactiveStatuses[i % inactiveStatuses.length];
      const inactRes = evaluateAttributionFraud({
        affiliate: { id: `a_${i}`, code: `c${i}`, email: `${baseUser}@acme${i}.io`, status: badStatus },
        customerEmail: `distinct${i}@other${i}.io`,
        blockSameDomain: true,
      });
      expect(inactRes.allowed).toBe(false);
      expect(inactRes.flags[0]?.code).toBe('inactive_affiliate');

      // Two distinct users on any public email domain must NEVER trigger self_referral_domain
      const pub = publicDomains[i % publicDomains.length];
      const pubRes = evaluateAttributionFraud({
        affiliate: { id: `a_${i}`, code: `c${i}`, email: `alice${i}@${pub}`, status: 'active' },
        customerEmail: `bob${i}@${pub}`,
        blockSameDomain: true,
      });
      expect(pubRes.decision).toBe('clean');

      // IP spike threshold boundary
      const clicks = i % 30;
      const ipRes = evaluateAttributionFraud({
        affiliate: { id: `a_${i}`, code: `c${i}`, email: `a${i}@corp${i}.io`, status: 'active' },
        customerEmail: `b${i}@other${i}.io`,
        blockSameDomain: true,
        recentClicksFromSameIp: clicks,
        ipSpikeThreshold: 15,
      });
      expect(ipRes.flags.some((f) => f.code === 'duplicate_ip_spike')).toBe(clicks >= 15);
    }
  });

  it('Property: CSV formula injection neutralization & input sanitization across 500 randomized payloads', () => {
    const rand = mulberry32(551234);
    const triggers = ['=', '+', '-', '@', '\t', '\r', '\n', ' =', '  +', '\t=CMD', '  @SUM(1,2)'];
    for (let i = 0; i < 500; i++) {
      const prefix = triggers[i % triggers.length];
      const payload = `${prefix}HYPERLINK("http://evil.test/${Math.floor(rand() * 9999)}")`;
      const cell = escapeCsvCell(payload);
      // Must be double-quoted and prefixed with single quote right after opening quote
      expect(cell.startsWith(`"'`)).toBe(true);
      expect(cell.endsWith(`"`)).toBe(true);
    }

    const csv = buildPayoutsCsv([
      {
        payoutId: 'pay_sec',
        affiliateCode: 'alice',
        affiliateName: ' =1+1',
        affiliateEmail: '\t@evil@test.io',
        payoutMethod: 'wise',
        payoutDetails: '\n+2+2',
        amountCents: 1234,
        currency: 'usd',
        commissionCount: 1,
        status: 'paid',
        referenceNote: '  -cmd',
        paidAt: '2026-12-04T00:00:00Z',
      },
    ]);
    expect(csv).toContain(`"' =1+1"`);
    expect(csv).toContain(`"'\t@evil@test.io"`);
    expect(csv).toContain(`"'\n+2+2"`);
    expect(csv).toContain(`"'  -cmd"`);

    // Sanitizer fuzz
    const badSchemes = ['javascript:alert(1)', 'JAVASCRIPT:void(0)', 'data:text/html,hi', 'vbscript:msgbox(1)', 'file:///etc/passwd'];
    for (const u of badSchemes) expect(sanitizeHttpUrl(u)).toBeNull();
    for (const bad of ['<svg>', 'a;b=c', 'a\r\nb', 'x', 'x'.repeat(65)]) {
      expect(sanitizeAffiliateCode(bad)).toBeNull();
      expect(sanitizeProgramSlug(bad)).toBeNull();
      expect(sanitizeCookieToken(bad)).toBeNull();
    }
  });

  it('Invariant: tenant/role isolation, DB constraints, non-double-pay payouts, and NaN PATCH safety', async () => {
    const db = getDb();
    const adminToken = createAdminSessionToken();
    const sarahToken = createPartnerSessionToken({
      id: 'aff_sarah',
      code: 'sarah',
      email: 'sarah@buildwithsarah.dev',
    });

    // Counterexample 4A: Partner portal_access_key & public API key hitting Admin routes MUST return 403
    const pkAdminRes = await overviewGet(
      new NextRequest('http://localhost:3104/api/dashboard/overview', {
        headers: { authorization: 'Bearer shair_pk_sarah_demo_key' },
      })
    );
    expect(pkAdminRes.status).toBe(403);

    const publicKey = 'shair_pub_test_key_123456';
    db.prepare(
      "INSERT INTO api_keys (id, name, key_prefix, key_hash, scope, last_used_at, created_at) VALUES ('key_pub_1', 'Pub', 'shair_pub_test', ?, 'public', NULL, ?)"
    ).run(hashApiKey(publicKey), new Date().toISOString());

    const pubAdminRes = await overviewGet(
      new NextRequest('http://localhost:3104/api/dashboard/overview', {
        headers: { authorization: `Bearer ${publicKey}` },
      })
    );
    expect(pubAdminRes.status).toBe(403);

    // Partner portal_access_key accessing Partner B MUST return 403
    const pkOtherPartner = await portalGet(
      new NextRequest('http://localhost:3104/api/portal/marcus', {
        headers: { authorization: 'Bearer shair_pk_sarah_demo_key' },
      }),
      { params: Promise.resolve({ code: 'marcus' }) }
    );
    expect(pkOtherPartner.status).toBe(403);

    // Partner session accessing Partner A succeeds
    const pkSelf = await portalGet(
      new NextRequest('http://localhost:3104/api/portal/sarah', {
        headers: { authorization: `Bearer ${sarahToken}` },
      }),
      { params: Promise.resolve({ code: 'sarah' }) }
    );
    expect(pkSelf.status).toBe(200);

    // Atomic payout double-pay prevention: 1st settles -> 201, 2nd identical call -> 400 (cannot double-pay!)
    const pay1 = await payoutsPost(
      new NextRequest('http://localhost:3104/api/payouts', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE_NAME}=${adminToken}` },
        body: JSON.stringify({ referenceNote: 'ATOMIC-1' }),
      })
    );
    expect(pay1.status).toBe(201);

    const pay2 = await payoutsPost(
      new NextRequest('http://localhost:3104/api/payouts', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE_NAME}=${adminToken}` },
        body: JSON.stringify({ referenceNote: 'ATOMIC-2' }),
      })
    );
    expect(pay2.status).toBe(400);

    // Paid commission cannot be mutated via PATCH or reassigned at SQLite layer
    const paidComm = db.prepare("SELECT id, payout_id FROM commissions WHERE status = 'paid' LIMIT 1").get() as {
      id: string;
      payout_id: string;
    };
    const patchPaid = await commissionPatch(
      new NextRequest(`http://localhost:3104/api/commissions/${paidComm.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE_NAME}=${adminToken}` },
        body: JSON.stringify({ status: 'pending' }),
      }),
      { params: Promise.resolve({ id: paidComm.id }) }
    );
    expect(patchPaid.status).toBe(400);

    // SQLite trigger physically prevents reassigning payout_id on settled commission
    expect(() =>
      db.prepare("UPDATE commissions SET payout_id = 'pay_seed_02' WHERE id = ?").run(paidComm.id)
    ).toThrow(/already settled/i);

    // SQLite CHECK physically prevents refunded_gross_cents > gross_amount_cents
    expect(() =>
      db.prepare('UPDATE commissions SET refunded_gross_cents = gross_amount_cents + 1 WHERE id = ?').run(paidComm.id)
    ).toThrow(/CHECK constraint/i);

    // Counterexample 4C: NaN / out-of-range PATCH /api/programs/[id] returns 400 (never 500)
    for (const badBody of [
      { commissionPercent: 150 },
      { commissionPercent: 'not-a-number' },
      { cookieWindowDays: 999 },
      { name: ' ' },
      { productUrl: 'javascript:alert(1)' },
    ]) {
      const badPatch = await programPatch(
        new NextRequest('http://localhost:3104/api/programs/prog_pulseflow', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE_NAME}=${adminToken}` },
          body: JSON.stringify(badBody),
        }),
        { params: Promise.resolve({ id: 'prog_pulseflow' }) }
      );
      expect(badPatch.status).toBe(400);
    }

    // /shair.js ETag + Cache-Control + 304 Not Modified
    const s1 = await shairScriptGet(new NextRequest('http://localhost:3104/shair.js'));
    expect(s1.status).toBe(200);
    const etag = s1.headers.get('etag');
    expect(etag).toBeTruthy();
    expect(s1.headers.get('cache-control')).toContain('max-age=3600');
    const s2 = await shairScriptGet(
      new NextRequest('http://localhost:3104/shair.js', { headers: { 'if-none-match': etag! } })
    );
    expect(s2.status).toBe(304);
  });

  it('Invariant: ACID trigger-maintained rollups match exact SQL SUM/COUNT ground truth across 150 random mutations + cascade delete', async () => {
    const db = getDb();
    const rand = mulberry32(314159);
    const adminToken = createAdminSessionToken();
    const affCodes = ['sarah', 'marcus', 'elena', 'kyle'];
    const invoiceIds: Array<{ inv: string; ch: string; gross: number }> = [];

    for (let step = 0; step < 150; step++) {
      const roll = rand();
      const code = affCodes[Math.floor(rand() * affCodes.length)];
      if (roll < 0.35) {
        // Insert click (valid or suspicious)
        const aff = db.prepare('SELECT id, program_id FROM affiliates WHERE code = ?').get(code) as {
          id: string;
          program_id: string;
        };
        db.prepare(
          `INSERT INTO clicks (id, program_id, affiliate_id, affiliate_code, visitor_id, ip_hash, user_agent, is_suspicious, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'PropTest', ?, ?)`
        ).run(generateId('clk'), aff.program_id, aff.id, code, generateId('vis'), `ip_${step % 10}`, step % 5 === 0 ? 1 : 0, new Date().toISOString());
      } else if (roll < 0.72) {
        // Process invoice.paid
        const inv = `in_prop_${step}`;
        const ch = `ch_prop_${step}`;
        const gross = (Math.floor(rand() * 500) + 10) * 100;
        processStripeEvent({
          id: `evt_prop_inv_${step}`,
          type: 'invoice.paid',
          data: {
            object: {
              id: inv,
              charge: ch,
              subscription: `sub_prop_${step}`,
              customer: `cus_prop_${step}`,
              customer_email: `cust${step}@unique${step}.io`,
              amount_paid: gross,
              currency: 'usd',
              metadata: { shair_referral: code },
            },
          },
        });
        invoiceIds.push({ inv, ch, gross });
      } else if (roll < 0.88 && invoiceIds.length > 0) {
        // Partial or full refund
        const target = invoiceIds[Math.floor(rand() * invoiceIds.length)];
        processStripeEvent({
          id: `evt_prop_ref_${step}`,
          type: 'charge.refunded',
          data: {
            object: {
              id: target.ch,
              invoice: target.inv,
              amount: target.gross,
              amount_refunded: Math.floor(rand() * (target.gross + 500)),
            },
          },
        });
      } else if (roll < 0.94) {
        // Settle payout batch
        await payoutsPost(
          new NextRequest('http://localhost:3104/api/payouts', {
            method: 'POST',
            headers: { 'content-type': 'application/json', cookie: `${ADMIN_COOKIE_NAME}=${adminToken}` },
            body: JSON.stringify({ ignoreThreshold: true, referenceNote: `PROP-${step}` }),
          })
        );
      } else {
        // Toggle an affiliate status
        const aff = db.prepare('SELECT id, status FROM affiliates WHERE code = ?').get('devweekly') as {
          id: string;
          status: string;
        };
        const next = aff.status === 'pending' ? 'active' : 'pending';
        db.prepare('UPDATE affiliates SET status = ? WHERE id = ?').run(next, aff.id);
      }
    }

    // Also test ON DELETE CASCADE via DELETE /api/programs/prog_bounty
    const delRes = await programDelete(
      new NextRequest('http://localhost:3104/api/programs/prog_bounty', {
        method: 'DELETE',
        headers: { cookie: `${ADMIN_COOKIE_NAME}=${adminToken}` },
      }),
      { params: Promise.resolve({ id: 'prog_bounty' }) }
    );
    expect(delRes.status).toBe(200);

    // Compare kpi_rollup against exact SQL ground truth (excluding internal version/pending_refund_count counters)
    const rollup = db
      .prepare(
        `SELECT id, total_revenue_cents, pending_commissions_cents, paid_out_cents,
                total_clawed_back_cents, active_affiliates, pending_affiliates,
                valid_clicks, total_conversions, flagged_commissions
         FROM kpi_rollup WHERE id = 1`
      )
      .get();
    const truth = db
      .prepare(
        `SELECT
          1 as id,
          (SELECT COALESCE(SUM(gross_amount_cents - refunded_gross_cents), 0) FROM commissions WHERE status != 'blocked') as total_revenue_cents,
          (SELECT COALESCE(SUM(commission_cents - clawed_back_cents), 0) FROM commissions WHERE status IN ('pending', 'approved')) as pending_commissions_cents,
          (SELECT COALESCE(SUM(commission_cents - clawed_back_cents), 0) FROM commissions WHERE status = 'paid') as paid_out_cents,
          (SELECT COALESCE(SUM(clawed_back_cents), 0) FROM commissions) as total_clawed_back_cents,
          (SELECT COUNT(*) FROM affiliates WHERE status = 'active') as active_affiliates,
          (SELECT COUNT(*) FROM affiliates WHERE status = 'pending') as pending_affiliates,
          (SELECT COUNT(*) FROM clicks WHERE is_suspicious = 0) as valid_clicks,
          (SELECT COUNT(*) FROM referrals WHERE status = 'converted') as total_conversions,
          (SELECT COUNT(*) FROM commissions WHERE status = 'flagged') as flagged_commissions`
      )
      .get();
    expect(rollup).toEqual(truth);

    // Compare every affiliate_rollup row against exact ground truth
    const affRollups = db
      .prepare(
        `SELECT affiliate_id, click_count, valid_click_count, signup_count, conversion_count,
                driven_revenue_cents, pending_only_cents, approved_only_cents, paid_commission_cents, fraud_flag_count
         FROM affiliate_rollup ORDER BY affiliate_id`
      )
      .all();
    const affTruth = db
      .prepare(
        `SELECT a.id as affiliate_id,
          (SELECT COUNT(*) FROM clicks cl WHERE cl.affiliate_id = a.id) as click_count,
          (SELECT COUNT(*) FROM clicks cl WHERE cl.affiliate_id = a.id AND cl.is_suspicious = 0) as valid_click_count,
          (SELECT COUNT(*) FROM referrals r WHERE r.affiliate_id = a.id) as signup_count,
          (SELECT COUNT(*) FROM referrals r WHERE r.affiliate_id = a.id AND r.status = 'converted') as conversion_count,
          (SELECT COALESCE(SUM(c.gross_amount_cents - c.refunded_gross_cents), 0) FROM commissions c WHERE c.affiliate_id = a.id AND c.status != 'blocked') as driven_revenue_cents,
          (SELECT COALESCE(SUM(c.commission_cents - c.clawed_back_cents), 0) FROM commissions c WHERE c.affiliate_id = a.id AND c.status = 'pending') as pending_only_cents,
          (SELECT COALESCE(SUM(c.commission_cents - c.clawed_back_cents), 0) FROM commissions c WHERE c.affiliate_id = a.id AND c.status = 'approved') as approved_only_cents,
          (SELECT COALESCE(SUM(c.commission_cents - c.clawed_back_cents), 0) FROM commissions c WHERE c.affiliate_id = a.id AND c.status = 'paid') as paid_commission_cents,
          (SELECT COUNT(*) FROM fraud_events fe WHERE fe.affiliate_id = a.id) as fraud_flag_count
         FROM affiliates a ORDER BY a.id`
      )
      .all();
    expect(affRollups).toEqual(affTruth);
  });
});
