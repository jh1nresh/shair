import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashIpAddress } from './sanitize';

export interface ProgramRow {
  id: string;
  slug: string;
  name: string;
  product_url: string;
  commission_type: 'percentage' | 'fixed';
  commission_bps: number;
  fixed_commission_cents: number;
  recurring_months: number | null;
  cookie_window_days: number;
  min_payout_cents: number;
  auto_approve_affiliates: number;
  block_same_domain: number;
  status: 'active' | 'paused';
  created_at: string;
}

export interface AffiliateRow {
  id: string;
  program_id: string;
  code: string;
  name: string;
  email: string;
  payout_method: string;
  payout_details: string;
  portal_access_key: string;
  status: 'active' | 'pending' | 'paused' | 'blocked';
  signup_ip_hash: string | null;
  created_at: string;
}

export interface CommissionRow {
  id: string;
  program_id: string;
  affiliate_id: string;
  referral_id: string | null;
  stripe_event_id: string;
  stripe_invoice_id: string | null;
  stripe_charge_id: string | null;
  stripe_subscription_id: string | null;
  customer_email: string | null;
  currency: string;
  gross_amount_cents: number;
  commission_cents: number;
  clawed_back_cents: number;
  refunded_gross_cents: number;
  status: 'pending' | 'approved' | 'paid' | 'reversed' | 'flagged' | 'blocked';
  fraud_flags_json: string;
  payout_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PayoutRow {
  id: string;
  program_id: string;
  affiliate_id: string;
  amount_cents: number;
  currency: string;
  method: string;
  reference_note: string;
  status: 'paid' | 'processing';
  created_at: string;
  paid_at: string;
}

export interface FraudEventRow {
  id: string;
  program_id: string | null;
  affiliate_id: string | null;
  event_type: string;
  severity: string;
  reason: string;
  metadata_json: string;
  created_at: string;
}

export interface ApiKeyRow {
  id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  scope: 'admin' | 'public';
  last_used_at: string | null;
  created_at: string;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS programs (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  product_url TEXT NOT NULL,
  commission_type TEXT NOT NULL CHECK (commission_type IN ('percentage', 'fixed')),
  commission_bps INTEGER NOT NULL DEFAULT 3000 CHECK (commission_bps >= 0 AND commission_bps <= 10000),
  fixed_commission_cents INTEGER NOT NULL DEFAULT 0 CHECK (fixed_commission_cents >= 0),
  recurring_months INTEGER NULL CHECK (recurring_months IS NULL OR recurring_months >= 1),
  cookie_window_days INTEGER NOT NULL DEFAULT 60 CHECK (cookie_window_days >= 1 AND cookie_window_days <= 365),
  min_payout_cents INTEGER NOT NULL DEFAULT 5000 CHECK (min_payout_cents >= 0),
  auto_approve_affiliates INTEGER NOT NULL DEFAULT 1,
  block_same_domain INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS affiliates (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  payout_method TEXT NOT NULL DEFAULT 'wise',
  payout_details TEXT NOT NULL DEFAULT '',
  portal_access_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'paused', 'blocked')),
  signup_ip_hash TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_affiliates_program_id ON affiliates(program_id);
CREATE INDEX IF NOT EXISTS idx_affiliates_code ON affiliates(code);

CREATE TABLE IF NOT EXISTS clicks (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  affiliate_code TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  referrer_url TEXT NULL,
  landing_url TEXT NULL,
  is_suspicious INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clicks_affiliate_created ON clicks(affiliate_id, created_at);
CREATE INDEX IF NOT EXISTS idx_clicks_ip_created ON clicks(ip_hash, created_at);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  visitor_id TEXT NULL,
  stripe_customer_id TEXT NULL,
  customer_email TEXT NULL,
  status TEXT NOT NULL DEFAULT 'lead' CHECK (status IN ('lead', 'converted', 'churned', 'flagged')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_referrals_stripe_customer ON referrals(stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_customer_email ON referrals(customer_email);
CREATE INDEX IF NOT EXISTS idx_referrals_affiliate ON referrals(affiliate_id);

CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'usd',
  method TEXT NOT NULL DEFAULT 'wise',
  reference_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'processing')),
  created_at TEXT NOT NULL,
  paid_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payouts_affiliate ON payouts(affiliate_id);

CREATE TABLE IF NOT EXISTS commissions (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  referral_id TEXT NULL REFERENCES referrals(id) ON DELETE SET NULL,
  stripe_event_id TEXT NOT NULL UNIQUE,
  stripe_invoice_id TEXT NULL,
  stripe_charge_id TEXT NULL,
  stripe_subscription_id TEXT NULL,
  customer_email TEXT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  gross_amount_cents INTEGER NOT NULL CHECK (gross_amount_cents >= 0),
  commission_cents INTEGER NOT NULL CHECK (commission_cents >= 0),
  clawed_back_cents INTEGER NOT NULL DEFAULT 0 CHECK (clawed_back_cents >= 0 AND clawed_back_cents <= commission_cents),
  refunded_gross_cents INTEGER NOT NULL DEFAULT 0 CHECK (refunded_gross_cents >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'reversed', 'flagged', 'blocked')),
  fraud_flags_json TEXT NOT NULL DEFAULT '[]',
  payout_id TEXT NULL REFERENCES payouts(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_commissions_invoice_unique
  ON commissions(stripe_invoice_id) WHERE stripe_invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_commissions_charge ON commissions(stripe_charge_id);
CREATE INDEX IF NOT EXISTS idx_commissions_subscription ON commissions(stripe_subscription_id);
CREATE INDEX IF NOT EXISTS idx_commissions_affiliate ON commissions(affiliate_id);

CREATE TABLE IF NOT EXISTS webhook_events (
  stripe_event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TEXT NOT NULL,
  status TEXT NOT NULL,
  summary_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS fraud_events (
  id TEXT PRIMARY KEY,
  program_id TEXT NULL REFERENCES programs(id) ON DELETE SET NULL,
  affiliate_id TEXT NULL REFERENCES affiliates(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  reason TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fraud_events_created ON fraud_events(created_at DESC);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL DEFAULT 'admin' CHECK (scope IN ('admin', 'public')),
  last_used_at TEXT NULL,
  created_at TEXT NOT NULL
);
`;

let dbInstance: Database.Database | null = null;
let currentDbPath: string | null = null;

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function daysAgo(days: number, hoursOffset = 0): string {
  const ms = Date.now() - days * 86_400_000 - hoursOffset * 3_600_000;
  return new Date(ms).toISOString();
}

function seedDemoData(db: Database.Database): void {
  const existing = db.prepare('SELECT COUNT(*) as count FROM programs').get() as { count: number };
  if (existing.count > 0) return;

  const tx = db.transaction(() => {
    // 1. Seed Programs
    db.prepare(`
      INSERT INTO programs (
        id, slug, name, product_url, commission_type, commission_bps, fixed_commission_cents,
        recurring_months, cookie_window_days, min_payout_cents, auto_approve_affiliates,
        block_same_domain, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'prog_pulseflow',
      'pulseflow',
      'PulseFlow Pro — 30% Recurring',
      'https://pulseflow.app',
      'percentage',
      3000,
      0,
      12,
      60,
      5000,
      1,
      1,
      'active',
      daysAgo(45)
    );

    db.prepare(`
      INSERT INTO programs (
        id, slug, name, product_url, commission_type, commission_bps, fixed_commission_cents,
        recurring_months, cookie_window_days, min_payout_cents, auto_approve_affiliates,
        block_same_domain, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'prog_bounty',
      'pulseflow-annual',
      'PulseFlow Enterprise Bounty',
      'https://pulseflow.app/enterprise',
      'fixed',
      0,
      10000,
      null,
      90,
      5000,
      0,
      1,
      'active',
      daysAgo(30)
    );

    // 2. Seed Affiliates
    const affiliates = [
      {
        id: 'aff_sarah',
        program_id: 'prog_pulseflow',
        code: 'sarah',
        name: 'Sarah Chen',
        email: 'sarah@buildwithsarah.dev',
        payout_method: 'wise',
        payout_details: 'sarah@buildwithsarah.dev (USD)',
        portal_access_key: 'shair_pk_sarah_demo_key',
        status: 'active',
        signup_ip_hash: hashIpAddress('203.0.113.10'),
        created_at: daysAgo(40),
      },
      {
        id: 'aff_marcus',
        program_id: 'prog_pulseflow',
        code: 'marcus',
        name: 'Marcus Rivera',
        email: 'marcus@saasweekly.io',
        payout_method: 'stripe_connect',
        payout_details: 'acct_1MarcusDemoConnect',
        portal_access_key: 'shair_pk_marcus_demo_key',
        status: 'active',
        signup_ip_hash: hashIpAddress('203.0.113.22'),
        created_at: daysAgo(35),
      },
      {
        id: 'aff_elena',
        program_id: 'prog_pulseflow',
        code: 'elena',
        name: 'Elena Rostova',
        email: 'elena@indiecraft.co',
        payout_method: 'paypal',
        payout_details: 'elena@indiecraft.co',
        portal_access_key: 'shair_pk_elena_demo_key',
        status: 'active',
        signup_ip_hash: hashIpAddress('203.0.113.34'),
        created_at: daysAgo(22),
      },
      {
        id: 'aff_devweekly',
        program_id: 'prog_bounty',
        code: 'devweekly',
        name: 'DevWeekly Newsletter',
        email: 'sponsors@devweekly.news',
        payout_method: 'wise',
        payout_details: 'billing@devweekly.news (USD)',
        portal_access_key: 'shair_pk_devweekly_demo_key',
        status: 'pending',
        signup_ip_hash: hashIpAddress('203.0.113.45'),
        created_at: daysAgo(4),
      },
      {
        id: 'aff_kyle',
        program_id: 'prog_pulseflow',
        code: 'kyle',
        name: 'Kyle Vance',
        email: 'kyle@northstar-labs.io',
        payout_method: 'paypal',
        payout_details: 'kyle@northstar-labs.io',
        portal_access_key: 'shair_pk_kyle_demo_key',
        status: 'active',
        signup_ip_hash: hashIpAddress('203.0.113.99'),
        created_at: daysAgo(15),
      },
    ];

    const insertAff = db.prepare(`
      INSERT INTO affiliates (
        id, program_id, code, name, email, payout_method, payout_details,
        portal_access_key, status, signup_ip_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of affiliates) {
      insertAff.run(
        a.id,
        a.program_id,
        a.code,
        a.name,
        a.email,
        a.payout_method,
        a.payout_details,
        a.portal_access_key,
        a.status,
        a.signup_ip_hash,
        a.created_at
      );
    }

    // 3. Seed Clicks
    const insertClick = db.prepare(`
      INSERT INTO clicks (
        id, program_id, affiliate_id, affiliate_code, visitor_id, ip_hash,
        user_agent, referrer_url, landing_url, is_suspicious, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const clickDistribution = [
      { affId: 'aff_sarah', code: 'sarah', progId: 'prog_pulseflow', count: 48, ref: 'https://youtube.com/@buildwithsarah' },
      { affId: 'aff_marcus', code: 'marcus', progId: 'prog_pulseflow', count: 36, ref: 'https://saasweekly.io/issue-142' },
      { affId: 'aff_elena', code: 'elena', progId: 'prog_pulseflow', count: 21, ref: 'https://x.com/elenarostova' },
      { affId: 'aff_kyle', code: 'kyle', progId: 'prog_pulseflow', count: 9, ref: 'https://northstar-labs.io/tools' },
    ];

    let clickSeq = 1;
    for (const d of clickDistribution) {
      for (let i = 0; i < d.count; i++) {
        insertClick.run(
          `clk_seed_${clickSeq++}`,
          d.progId,
          d.affId,
          d.code,
          `vis_${d.code}_${i + 1}`,
          hashIpAddress(`198.51.100.${(clickSeq % 220) + 1}`),
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
          d.ref,
          `https://pulseflow.app/?via=${d.code}`,
          0,
          daysAgo(Math.max(1, 30 - (i % 29)), i % 18)
        );
      }
    }

    // 4. Seed Referrals
    const insertRef = db.prepare(`
      INSERT INTO referrals (id, program_id, affiliate_id, visitor_id, stripe_customer_id, customer_email, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const referrals = [
      ['ref_01', 'prog_pulseflow', 'aff_sarah', 'vis_sarah_1', 'cus_acme_01', 'cto@acmedesign.io', 'converted', daysAgo(28)],
      ['ref_02', 'prog_pulseflow', 'aff_sarah', 'vis_sarah_2', 'cus_lumen_02', 'ops@lumenhq.com', 'converted', daysAgo(18)],
      ['ref_03', 'prog_pulseflow', 'aff_sarah', 'vis_sarah_3', 'cus_kestrel_03', 'billing@kestrel.ai', 'converted', daysAgo(7)],
      ['ref_04', 'prog_pulseflow', 'aff_marcus', 'vis_marcus_1', 'cus_verge_04', 'founder@vergeops.co', 'converted', daysAgo(26)],
      ['ref_05', 'prog_pulseflow', 'aff_marcus', 'vis_marcus_2', 'cus_forma_05', 'finance@formastudio.dev', 'converted', daysAgo(9)],
      ['ref_06', 'prog_pulseflow', 'aff_elena', 'vis_elena_1', 'cus_oak_06', 'maya@oaknotes.app', 'converted', daysAgo(12)],
      ['ref_07', 'prog_pulseflow', 'aff_kyle', 'vis_kyle_1', 'cus_ns_07', 'team@northstar-labs.io', 'flagged', daysAgo(3)],
    ] as const;

    for (const r of referrals) {
      insertRef.run(...r);
    }

    // 5. Seed Completed Payout Batch
    db.prepare(`
      INSERT INTO payouts (id, program_id, affiliate_id, amount_cents, currency, method, reference_note, status, created_at, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'pay_seed_01',
      'prog_pulseflow',
      'aff_sarah',
      29700,
      'usd',
      'wise',
      'WISE-BATCH-2026-11',
      'paid',
      daysAgo(14),
      daysAgo(14)
    );

    db.prepare(`
      INSERT INTO payouts (id, program_id, affiliate_id, amount_cents, currency, method, reference_note, status, created_at, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'pay_seed_02',
      'prog_pulseflow',
      'aff_marcus',
      14700,
      'usd',
      'stripe_connect',
      'TR_STRIPE_2026_11',
      'paid',
      daysAgo(14),
      daysAgo(14)
    );

    // 6. Seed Commissions (exact integer cents)
    const insertComm = db.prepare(`
      INSERT INTO commissions (
        id, program_id, affiliate_id, referral_id, stripe_event_id, stripe_invoice_id,
        stripe_charge_id, stripe_subscription_id, customer_email, currency,
        gross_amount_cents, commission_cents, clawed_back_cents, refunded_gross_cents,
        status, fraud_flags_json, payout_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedCommissions = [
      // Paid batch for Sarah ($990 gross -> $297.00 commission)
      [
        'com_seed_01', 'prog_pulseflow', 'aff_sarah', 'ref_01', 'evt_seed_01', 'in_seed_01',
        'ch_seed_01', 'sub_acme_01', 'cto@acmedesign.io', 'usd',
        99000, 29700, 0, 0, 'paid', '[]', 'pay_seed_01', daysAgo(28), daysAgo(14),
      ],
      // Approved & ready to pay for Sarah ($490 gross -> $147.00)
      [
        'com_seed_02', 'prog_pulseflow', 'aff_sarah', 'ref_02', 'evt_seed_02', 'in_seed_02',
        'ch_seed_02', 'sub_lumen_02', 'ops@lumenhq.com', 'usd',
        49000, 14700, 0, 0, 'approved', '[]', null, daysAgo(18), daysAgo(10),
      ],
      // Pending for Sarah ($299 gross -> $89.70)
      [
        'com_seed_03', 'prog_pulseflow', 'aff_sarah', 'ref_03', 'evt_seed_03', 'in_seed_03',
        'ch_seed_03', 'sub_kestrel_03', 'billing@kestrel.ai', 'usd',
        29900, 8970, 0, 0, 'pending', '[]', null, daysAgo(7), daysAgo(7),
      ],
      // Paid for Marcus ($490 gross -> $147.00)
      [
        'com_seed_04', 'prog_pulseflow', 'aff_marcus', 'ref_04', 'evt_seed_04', 'in_seed_04',
        'ch_seed_04', 'sub_verge_04', 'founder@vergeops.co', 'usd',
        49000, 14700, 0, 0, 'paid', '[]', 'pay_seed_02', daysAgo(26), daysAgo(14),
      ],
      // Pending for Marcus ($790 gross -> $237.00)
      [
        'com_seed_05', 'prog_pulseflow', 'aff_marcus', 'ref_05', 'evt_seed_05', 'in_seed_05',
        'ch_seed_05', 'sub_forma_05', 'finance@formastudio.dev', 'usd',
        79000, 23700, 0, 0, 'pending', '[]', null, daysAgo(9), daysAgo(9),
      ],
      // Partially refunded for Elena ($300 gross, $90 commission, $100 refunded -> $30 clawed back, $60 net pending)
      [
        'com_seed_06', 'prog_pulseflow', 'aff_elena', 'ref_06', 'evt_seed_06', 'in_seed_06',
        'ch_seed_06', 'sub_oak_06', 'maya@oaknotes.app', 'usd',
        30000, 9000, 3000, 10000, 'pending', '[]', null, daysAgo(12), daysAgo(5),
      ],
      // Flagged same-domain referral for Kyle ($199 gross -> $59.70 held for review)
      [
        'com_seed_07', 'prog_pulseflow', 'aff_kyle', 'ref_07', 'evt_seed_07', 'in_seed_07',
        'ch_seed_07', 'sub_ns_07', 'team@northstar-labs.io', 'usd',
        19900, 5970, 0, 0, 'flagged',
        JSON.stringify([
          {
            code: 'self_referral_domain',
            severity: 'high',
            message: 'Same-company domain detected (@northstar-labs.io) between customer and affiliate "kyle".',
          },
        ]),
        null, daysAgo(3), daysAgo(3),
      ],
    ] as const;

    for (const c of seedCommissions) {
      insertComm.run(...c);
    }

    // 7. Seed Webhook Event IDs for idempotency table
    const insertEvt = db.prepare(`
      INSERT INTO webhook_events (stripe_event_id, event_type, processed_at, status, summary_json)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (let i = 1; i <= 7; i++) {
      insertEvt.run(
        `evt_seed_0${i}`,
        'invoice.paid',
        daysAgo(30 - i * 3),
        'processed',
        JSON.stringify({ seeded: true })
      );
    }

    // 8. Seed Fraud Events
    db.prepare(`
      INSERT INTO fraud_events (id, program_id, affiliate_id, event_type, severity, reason, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'frd_seed_01',
      'prog_pulseflow',
      'aff_kyle',
      'self_referral_domain',
      'high',
      'Same-company domain detected (@northstar-labs.io) between customer and affiliate "kyle".',
      JSON.stringify({ customerEmail: 'team@northstar-labs.io', affiliateEmail: 'kyle@northstar-labs.io' }),
      daysAgo(3)
    );

    db.prepare(`
      INSERT INTO fraud_events (id, program_id, affiliate_id, event_type, severity, reason, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'frd_seed_02',
      'prog_pulseflow',
      'aff_kyle',
      'self_referral_email',
      'critical',
      'Self-referral blocked: customer email matches affiliate email (kyle@northstar-labs.io).',
      JSON.stringify({ customerEmail: 'kyle+test@northstar-labs.io', stripeEventId: 'evt_seed_blocked_01' }),
      daysAgo(6)
    );

    // 9. Seed default API Key (raw key shown in .env.example for local dev)
    const defaultAdminKey = process.env.SHAIR_BOOTSTRAP_API_KEY || 'shair_live_demo_admin_key_9f8e7d6c';
    db.prepare(`
      INSERT INTO api_keys (id, name, key_prefix, key_hash, scope, last_used_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      'key_seed_admin',
      'Default Backend Integration Key',
      defaultAdminKey.slice(0, 14),
      hashApiKey(defaultAdminKey),
      'admin',
      null,
      daysAgo(45)
    );
  });

  tx();
}

export function getDb(overridePath?: string): Database.Database {
  const defaultPath = process.env.VERCEL
    ? path.join('/tmp', 'shair', 'shair.db')
    : path.join(process.cwd(), 'data', 'shair.db');
  const targetPath = overridePath || process.env.SHAIR_DB_PATH || defaultPath;

  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance;
  }

  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }

  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(targetPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA_SQL);

  const shouldSeed =
    process.env.SHAIR_SEED !== 'false' && targetPath !== ':memory:';
  if (shouldSeed) {
    seedDemoData(db);
  }

  dbInstance = db;
  currentDbPath = targetPath;
  return db;
}

export function initTestDb(seed = false): Database.Database {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore
    }
    dbInstance = null;
  }
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA_SQL);
  if (seed) {
    seedDemoData(db);
  }
  dbInstance = db;
  currentDbPath = ':memory:';
  process.env.SHAIR_DB_PATH = ':memory:';
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    currentDbPath = null;
  }
}
