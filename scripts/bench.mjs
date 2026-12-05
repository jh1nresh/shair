#!/usr/bin/env node
/**
 * Reproducible hot-path performance benchmark for Shair.
 * Measures real route handlers & processor functions against a realistic SQLite dataset:
 *   5 programs, 60 affiliates, 4,000 clicks, 1,200 referrals, 1,500 commissions, 600 webhooks, 200 fraud events.
 *
 * Usage: node scripts/bench.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const root = process.cwd();
const tmpDb = path.join(os.tmpdir(), `shair-bench-${process.pid}.db`);
process.env.SHAIR_DB_PATH = tmpDb;
process.env.SHAIR_SEED = 'false';

function cleanup() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(`${tmpDb}${suffix}`);
    } catch {
      // ignore
    }
  }
}

async function benchAsync(name, warmup, iters, fn) {
  for (let i = 0; i < warmup; i++) await fn(i);
  const start = performance.now();
  for (let i = 0; i < iters; i++) await fn(i + warmup);
  const elapsedMs = performance.now() - start;
  const msPerOp = elapsedMs / iters;
  const opsPerSec = 1000 / msPerOp;
  return { name, iters, elapsedMs, msPerOp, opsPerSec };
}

function benchSync(name, warmup, iters, fn) {
  for (let i = 0; i < warmup; i++) fn(i);
  const start = performance.now();
  for (let i = 0; i < iters; i++) fn(i + warmup);
  const elapsedMs = performance.now() - start;
  const msPerOp = elapsedMs / iters;
  const opsPerSec = 1000 / msPerOp;
  return { name, iters, elapsedMs, msPerOp, opsPerSec };
}

async function main() {
  cleanup();
  const vite = await createServer({
    root,
    logLevel: 'error',
    server: { middlewareMode: true },
    resolve: {
      alias: {
        '@': path.resolve(root, 'src'),
        '@ee': path.resolve(root, 'ee'),
      },
    },
    ssr: {
      external: ['better-sqlite3', 'next/server'],
    },
  });

  try {
    const { NextRequest } = await import('next/server.js');
    const dbMod = await vite.ssrLoadModule('/src/lib/db.ts');
    const authMod = await vite.ssrLoadModule('/src/lib/auth.ts');
    const procMod = await vite.ssrLoadModule('/src/lib/processor.ts');
    const overviewMod = await vite.ssrLoadModule('/src/app/api/dashboard/overview/route.ts');
    const portalMod = await vite.ssrLoadModule('/src/app/api/portal/[code]/route.ts');
    const clickMod = await vite.ssrLoadModule('/src/app/api/track/click/route.ts');
    const scriptMod = await vite.ssrLoadModule('/src/app/shair.js/route.ts');

    const db = dbMod.getDb(tmpDb);

    // Populate realistic dataset inside one transaction
    const now = Date.now();
    const iso = (daysBack) => new Date(now - daysBack * 86_400_000).toISOString();

    db.transaction(() => {
      const insProg = db.prepare(`
        INSERT INTO programs (
          id, slug, name, product_url, commission_type, commission_bps, fixed_commission_cents,
          recurring_months, cookie_window_days, min_payout_cents, auto_approve_affiliates,
          block_same_domain, status, created_at
        ) VALUES (?, ?, ?, ?, 'percentage', 3000, 0, 12, 60, 5000, 1, 1, 'active', ?)
      `);
      for (let p = 0; p < 5; p++) {
        insProg.run(`prog_${p}`, `prog-${p}`, `Program ${p}`, `https://app${p}.example.com`, iso(90 - p));
      }

      const insAff = db.prepare(`
        INSERT INTO affiliates (
          id, program_id, code, name, email, payout_method, payout_details,
          portal_access_key, status, signup_ip_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, 'wise', ?, ?, ?, ?, ?)
      `);
      for (let a = 0; a < 60; a++) {
        const status = a < 50 ? 'active' : a < 55 ? 'pending' : 'paused';
        insAff.run(
          `aff_${a}`,
          `prog_${a % 5}`,
          `partner${a}`,
          `Partner ${a}`,
          `partner${a}@creator${a}.dev`,
          `partner${a}@creator${a}.dev`,
          `shair_pk_bench_${a}`,
          status,
          `iphash_aff_${a}`,
          iso(80 - (a % 60))
        );
      }

      const insClick = db.prepare(`
        INSERT INTO clicks (
          id, program_id, affiliate_id, affiliate_code, visitor_id, ip_hash,
          user_agent, referrer_url, landing_url, is_suspicious, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'BenchAgent/1.0', 'https://x.com', 'https://app.example.com', ?, ?)
      `);
      for (let c = 0; c < 4000; c++) {
        const a = c % 60;
        insClick.run(
          `clk_b_${c}`,
          `prog_${a % 5}`,
          `aff_${a}`,
          `partner${a}`,
          `vis_${c}`,
          `ip_${c % 500}`,
          c % 40 === 0 ? 1 : 0,
          iso((c % 60) + (c % 24) / 24)
        );
      }

      const insRef = db.prepare(`
        INSERT INTO referrals (
          id, program_id, affiliate_id, visitor_id, stripe_customer_id, customer_email, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (let r = 0; r < 1200; r++) {
        const a = r % 50;
        insRef.run(
          `ref_b_${r}`,
          `prog_${a % 5}`,
          `aff_${a}`,
          `vis_${r}`,
          `cus_b_${r}`,
          `buyer${r}@company${r % 200}.io`,
          r % 15 === 0 ? 'flagged' : 'converted',
          iso(r % 60)
        );
      }

      const insPay = db.prepare(`
        INSERT INTO payouts (
          id, program_id, affiliate_id, amount_cents, currency, method, reference_note, status, created_at, paid_at
        ) VALUES (?, ?, ?, ?, 'usd', 'wise', 'BATCH-BENCH', 'paid', ?, ?)
      `);
      for (let py = 0; py < 100; py++) {
        const a = py % 50;
        insPay.run(`pay_b_${py}`, `prog_${a % 5}`, `aff_${a}`, 15000, iso(py % 30), iso(py % 30));
      }

      const insComm = db.prepare(`
        INSERT INTO commissions (
          id, program_id, affiliate_id, referral_id, stripe_event_id, stripe_invoice_id,
          stripe_charge_id, stripe_subscription_id, customer_email, currency,
          gross_amount_cents, commission_cents, clawed_back_cents, refunded_gross_cents,
          status, fraud_flags_json, payout_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, ?, ?, ?, '[]', ?, ?, ?)
      `);
      const statuses = ['pending', 'approved', 'paid', 'reversed', 'flagged'];
      for (let cm = 0; cm < 1500; cm++) {
        const a = cm % 50;
        const st = statuses[cm % statuses.length];
        const gross = 19900;
        const comm = 5970;
        const clawed = st === 'reversed' ? comm : cm % 10 === 0 ? 1500 : 0;
        const refGross = st === 'reversed' ? gross : cm % 10 === 0 ? 5000 : 0;
        const payId = st === 'paid' ? `pay_b_${cm % 100}` : null;
        insComm.run(
          `com_b_${cm}`,
          `prog_${a % 5}`,
          `aff_${a}`,
          `ref_b_${cm % 1200}`,
          `evt_b_${cm}`,
          `in_b_${cm}`,
          `ch_b_${cm}`,
          `sub_b_${cm % 300}`,
          `buyer${cm}@company${cm % 200}.io`,
          gross,
          comm,
          clawed,
          refGross,
          st,
          payId,
          iso(cm % 60),
          iso(cm % 60)
        );
      }

      const insEvt = db.prepare(`
        INSERT INTO webhook_events (stripe_event_id, event_type, processed_at, status, summary_json)
        VALUES (?, 'invoice.paid', ?, 'processed', '{}')
      `);
      for (let e = 0; e < 600; e++) {
        insEvt.run(`evt_b_${e}`, iso(e % 30));
      }

      const insFraud = db.prepare(`
        INSERT INTO fraud_events (id, program_id, affiliate_id, event_type, severity, reason, metadata_json, created_at)
        VALUES (?, ?, ?, 'self_referral_domain', 'high', 'Bench fraud event', '{}', ?)
      `);
      for (let f = 0; f < 200; f++) {
        const a = f % 50;
        insFraud.run(`frd_b_${f}`, `prog_${a % 5}`, `aff_${a}`, iso(f % 30));
      }
    })();

    const adminToken = authMod.createAdminSessionToken();
    const partnerToken = authMod.createPartnerSessionToken({
      id: 'aff_0',
      code: 'partner0',
      email: 'partner0@creator0.dev',
    });

    const results = [];

    // 1. Founder dashboard overview aggregation
    results.push(
      await benchAsync('GET /api/dashboard/overview', 5, 50, async () => {
        const req = new NextRequest('http://localhost:3104/api/dashboard/overview', {
          headers: { cookie: `${authMod.ADMIN_COOKIE_NAME}=${adminToken}` },
        });
        const res = await overviewMod.GET(req);
        if (res.status !== 200) throw new Error(`overview status ${res.status}`);
        await res.json();
      })
    );

    // 2. Partner portal lookup
    results.push(
      await benchAsync('GET /api/portal/[code]', 10, 150, async () => {
        const req = new NextRequest('http://localhost:3104/api/portal/partner0', {
          headers: { cookie: `${authMod.PARTNER_COOKIE_NAME}=${partnerToken}` },
        });
        const res = await portalMod.GET(req, { params: Promise.resolve({ code: 'partner0' }) });
        if (res.status !== 200) throw new Error(`portal status ${res.status}`);
        await res.json();
      })
    );

    // 3. Click tracking ingestion + IP spike check
    results.push(
      await benchAsync('POST /api/track/click', 10, 100, async (i) => {
        const req = new NextRequest('http://localhost:3104/api/track/click', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': `203.0.113.${(i % 200) + 1}`,
          },
          body: JSON.stringify({
            code: `partner${i % 50}`,
            landingUrl: 'https://app0.example.com/?via=partner0',
          }),
        });
        const res = await clickMod.POST(req);
        if (res.status !== 201) throw new Error(`click status ${res.status}`);
      })
    );

    // 4. Stripe webhook invoice.paid + proportional charge.refunded pair
    results.push(
      benchSync('processStripeEvent (invoice.paid + 50% refund)', 10, 100, (i) => {
        const inv = `in_bench_live_${i}`;
        const ch = `ch_bench_live_${i}`;
        const r1 = procMod.processStripeEvent({
          id: `evt_bench_inv_${i}`,
          type: 'invoice.paid',
          data: {
            object: {
              id: inv,
              charge: ch,
              subscription: `sub_bench_live_${i}`,
              customer: `cus_bench_live_${i}`,
              customer_email: `livebuyer${i}@fresh${i}.io`,
              amount_paid: 29900,
              currency: 'usd',
              metadata: { shair_referral: `partner${i % 50}` },
            },
          },
        });
        if (r1.status !== 'processed') throw new Error(`inv status ${r1.status}`);
        const r2 = procMod.processStripeEvent({
          id: `evt_bench_ref_${i}`,
          type: 'charge.refunded',
          data: {
            object: {
              id: ch,
              invoice: inv,
              amount: 29900,
              amount_refunded: 14950,
              currency: 'usd',
            },
          },
        });
        if (r2.status !== 'processed') throw new Error(`ref status ${r2.status}`);
      })
    );

    // 5. /shair.js ETag conditional GET
    const initialScriptRes = await scriptMod.GET(new NextRequest('http://localhost:3104/shair.js'));
    const etag = initialScriptRes.headers.get('etag');
    results.push(
      await benchAsync('GET /shair.js (conditional ETag)', 10, 200, async () => {
        const req = new NextRequest('http://localhost:3104/shair.js', {
          headers: etag ? { 'if-none-match': etag } : {},
        });
        const res = await scriptMod.GET(req);
        if (res.status !== 200 && res.status !== 304) throw new Error(`shair.js ${res.status}`);
      })
    );

    console.log('\n=== Shair Hot-Path Benchmark ===');
    console.log(
      'Dataset: 5 programs | 60 affiliates | 4,000 clicks | 1,200 referrals | 1,500 commissions | 600 webhooks | 200 fraud events\n'
    );
    console.log('| Benchmark | Iters | ms / op | ops / sec |');
    console.log('| --- | ---: | ---: | ---: |');
    for (const r of results) {
      console.log(
        `| ${r.name} | ${r.iters} | ${r.msPerOp.toFixed(3)} | ${Math.round(r.opsPerSec).toLocaleString()} |`
      );
    }
    console.log(`\n/shair.js ETag header present: ${Boolean(etag)}\n`);

    dbMod.closeDb();
  } finally {
    await vite.close();
    cleanup();
  }
}

main().catch((err) => {
  cleanup();
  console.error(err);
  process.exit(1);
});
