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

const REV_EXPR = (p: 'NEW' | 'OLD') => `(CASE WHEN ${p}.status != 'blocked' THEN ${p}.gross_amount_cents - ${p}.refunded_gross_cents ELSE 0 END)`;
const PROG_REV_EXPR = (p: 'NEW' | 'OLD') => `(CASE WHEN ${p}.status NOT IN ('blocked','reversed') THEN ${p}.gross_amount_cents - ${p}.refunded_gross_cents ELSE 0 END)`;
const NET_STATUS = (p: 'NEW' | 'OLD', cond: string) => `(CASE WHEN ${p}.status ${cond} THEN ${p}.commission_cents - ${p}.clawed_back_cents ELSE 0 END)`;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS programs (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, product_url TEXT NOT NULL,
  commission_type TEXT NOT NULL CHECK (commission_type IN ('percentage', 'fixed')),
  commission_bps INTEGER NOT NULL DEFAULT 3000 CHECK (commission_bps >= 0 AND commission_bps <= 10000),
  fixed_commission_cents INTEGER NOT NULL DEFAULT 0 CHECK (fixed_commission_cents >= 0),
  recurring_months INTEGER NULL CHECK (recurring_months IS NULL OR recurring_months >= 1),
  cookie_window_days INTEGER NOT NULL DEFAULT 60 CHECK (cookie_window_days >= 1 AND cookie_window_days <= 365),
  min_payout_cents INTEGER NOT NULL DEFAULT 5000 CHECK (min_payout_cents >= 0),
  auto_approve_affiliates INTEGER NOT NULL DEFAULT 1, block_same_domain INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')), created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS affiliates (
  id TEXT PRIMARY KEY, program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, email TEXT NOT NULL,
  payout_method TEXT NOT NULL DEFAULT 'wise', payout_details TEXT NOT NULL DEFAULT '',
  portal_access_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'paused', 'blocked')),
  signup_ip_hash TEXT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_affiliates_program_id ON affiliates(program_id);
CREATE INDEX IF NOT EXISTS idx_affiliates_portal_key ON affiliates(portal_access_key);

CREATE TABLE IF NOT EXISTS clicks (
  id TEXT PRIMARY KEY, program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE, affiliate_code TEXT NOT NULL,
  visitor_id TEXT NOT NULL, ip_hash TEXT NOT NULL, user_agent TEXT NOT NULL DEFAULT '',
  referrer_url TEXT NULL, landing_url TEXT NULL,
  is_suspicious INTEGER NOT NULL DEFAULT 0 CHECK (is_suspicious IN (0, 1)), created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_clicks_affiliate_created ON clicks(affiliate_id, created_at);
CREATE INDEX IF NOT EXISTS idx_clicks_ip_created ON clicks(ip_hash, created_at);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY, program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE, visitor_id TEXT NULL,
  stripe_customer_id TEXT NULL, customer_email TEXT NULL,
  status TEXT NOT NULL DEFAULT 'lead' CHECK (status IN ('lead', 'converted', 'churned', 'flagged')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_referrals_stripe_customer ON referrals(stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_customer_email ON referrals(customer_email);
CREATE INDEX IF NOT EXISTS idx_referrals_affiliate ON referrals(affiliate_id);

CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY, program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0), currency TEXT NOT NULL DEFAULT 'usd',
  method TEXT NOT NULL DEFAULT 'wise', reference_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'processing')),
  created_at TEXT NOT NULL, paid_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payouts_paid_at ON payouts(paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_payouts_aff_paid_at ON payouts(affiliate_id, paid_at DESC);

CREATE TABLE IF NOT EXISTS commissions (
  id TEXT PRIMARY KEY, program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  referral_id TEXT NULL REFERENCES referrals(id) ON DELETE SET NULL,
  stripe_event_id TEXT NOT NULL UNIQUE, stripe_invoice_id TEXT NULL, stripe_charge_id TEXT NULL,
  stripe_subscription_id TEXT NULL, customer_email TEXT NULL, currency TEXT NOT NULL DEFAULT 'usd',
  gross_amount_cents INTEGER NOT NULL CHECK (gross_amount_cents >= 0),
  commission_cents INTEGER NOT NULL CHECK (commission_cents >= 0),
  clawed_back_cents INTEGER NOT NULL DEFAULT 0 CHECK (clawed_back_cents >= 0 AND clawed_back_cents <= commission_cents),
  refunded_gross_cents INTEGER NOT NULL DEFAULT 0 CHECK (refunded_gross_cents >= 0 AND refunded_gross_cents <= gross_amount_cents),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'reversed', 'flagged', 'blocked')),
  fraud_flags_json TEXT NOT NULL DEFAULT '[]',
  payout_id TEXT NULL REFERENCES payouts(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  CHECK (status != 'paid' OR payout_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_commissions_invoice_unique ON commissions(stripe_invoice_id) WHERE stripe_invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_commissions_charge ON commissions(stripe_charge_id) WHERE stripe_charge_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_commissions_subscription ON commissions(stripe_subscription_id) WHERE stripe_subscription_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_commissions_created_at ON commissions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_commissions_aff_created ON commissions(affiliate_id, created_at DESC) WHERE status != 'blocked';
CREATE INDEX IF NOT EXISTS idx_commissions_aff_status ON commissions(affiliate_id, status) WHERE payout_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_commissions_payout_id ON commissions(payout_id) WHERE payout_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pending_refunds (
  stripe_event_id TEXT PRIMARY KEY, stripe_charge_id TEXT NULL, stripe_invoice_id TEXT NULL,
  amount_refunded_cents INTEGER NULL CHECK (amount_refunded_cents IS NULL OR amount_refunded_cents >= 0),
  is_void INTEGER NOT NULL DEFAULT 0 CHECK (is_void IN (0, 1)),
  applied_commission_id TEXT NULL REFERENCES commissions(id) ON DELETE SET NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pending_refunds_charge ON pending_refunds(stripe_charge_id) WHERE applied_commission_id IS NULL AND stripe_charge_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pending_refunds_invoice ON pending_refunds(stripe_invoice_id) WHERE applied_commission_id IS NULL AND stripe_invoice_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS webhook_events (
  stripe_event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, processed_at TEXT NOT NULL,
  status TEXT NOT NULL, summary_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS fraud_events (
  id TEXT PRIMARY KEY, program_id TEXT NULL REFERENCES programs(id) ON DELETE SET NULL,
  affiliate_id TEXT NULL REFERENCES affiliates(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL, severity TEXT NOT NULL, reason TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fraud_events_created ON fraud_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fraud_events_affiliate ON fraud_events(affiliate_id) WHERE affiliate_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, key_prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL DEFAULT 'admin' CHECK (scope IN ('admin', 'public')),
  last_used_at TEXT NULL, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kpi_rollup (
  id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL DEFAULT 1,
  pending_refund_count INTEGER NOT NULL DEFAULT 0,
  total_revenue_cents INTEGER NOT NULL DEFAULT 0, pending_commissions_cents INTEGER NOT NULL DEFAULT 0,
  paid_out_cents INTEGER NOT NULL DEFAULT 0, total_clawed_back_cents INTEGER NOT NULL DEFAULT 0,
  active_affiliates INTEGER NOT NULL DEFAULT 0, pending_affiliates INTEGER NOT NULL DEFAULT 0,
  valid_clicks INTEGER NOT NULL DEFAULT 0, total_conversions INTEGER NOT NULL DEFAULT 0,
  flagged_commissions INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO kpi_rollup(id) VALUES (1);

CREATE TABLE IF NOT EXISTS program_rollup (
  program_id TEXT PRIMARY KEY REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_count INTEGER NOT NULL DEFAULT 0, net_revenue_cents INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS affiliate_rollup (
  affiliate_id TEXT PRIMARY KEY REFERENCES affiliates(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1, click_count INTEGER NOT NULL DEFAULT 0,
  valid_click_count INTEGER NOT NULL DEFAULT 0, signup_count INTEGER NOT NULL DEFAULT 0,
  conversion_count INTEGER NOT NULL DEFAULT 0, driven_revenue_cents INTEGER NOT NULL DEFAULT 0,
  pending_only_cents INTEGER NOT NULL DEFAULT 0, approved_only_cents INTEGER NOT NULL DEFAULT 0,
  paid_commission_cents INTEGER NOT NULL DEFAULT 0, fraud_flag_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS payout_rollup (
  payout_id TEXT PRIMARY KEY REFERENCES payouts(id) ON DELETE CASCADE,
  commission_count INTEGER NOT NULL DEFAULT 0
);

CREATE TRIGGER IF NOT EXISTS trg_commissions_immutable_payout BEFORE UPDATE ON commissions
WHEN OLD.payout_id IS NOT NULL AND ((NEW.payout_id IS NOT NULL AND NEW.payout_id != OLD.payout_id)
  OR (NEW.payout_id IS NULL AND EXISTS (SELECT 1 FROM payouts WHERE id = OLD.payout_id)))
BEGIN SELECT RAISE(ABORT, 'Commission already settled in a payout batch'); END;

CREATE TRIGGER IF NOT EXISTS trg_programs_ai AFTER INSERT ON programs BEGIN
  INSERT OR IGNORE INTO program_rollup(program_id) VALUES (NEW.id);
  UPDATE kpi_rollup SET version = version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_programs_au AFTER UPDATE ON programs BEGIN
  UPDATE affiliate_rollup SET version = version + 1 WHERE affiliate_id IN (SELECT id FROM affiliates WHERE program_id = NEW.id);
  UPDATE kpi_rollup SET version = version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_programs_ad AFTER DELETE ON programs BEGIN
  UPDATE kpi_rollup SET version = version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_payouts_ai AFTER INSERT ON payouts BEGIN
  INSERT OR IGNORE INTO payout_rollup(payout_id) VALUES (NEW.id);
  UPDATE affiliate_rollup SET version = version + 1 WHERE affiliate_id = NEW.affiliate_id;
  UPDATE kpi_rollup SET version = version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_payouts_ad AFTER DELETE ON payouts BEGIN
  UPDATE affiliate_rollup SET version = version + 1 WHERE affiliate_id = OLD.affiliate_id;
  UPDATE kpi_rollup SET version = version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_api_keys_ai AFTER INSERT ON api_keys BEGIN UPDATE kpi_rollup SET version = version + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS trg_api_keys_ad AFTER DELETE ON api_keys BEGIN UPDATE kpi_rollup SET version = version + 1 WHERE id = 1; END;

CREATE TRIGGER IF NOT EXISTS trg_pending_refunds_ai AFTER INSERT ON pending_refunds WHEN NEW.applied_commission_id IS NULL BEGIN
  UPDATE kpi_rollup SET pending_refund_count = pending_refund_count + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_pending_refunds_au AFTER UPDATE OF applied_commission_id ON pending_refunds
WHEN OLD.applied_commission_id IS NULL AND NEW.applied_commission_id IS NOT NULL BEGIN
  UPDATE kpi_rollup SET pending_refund_count = pending_refund_count - 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_affiliates_ai AFTER INSERT ON affiliates BEGIN
  INSERT OR IGNORE INTO affiliate_rollup(affiliate_id) VALUES (NEW.id);
  UPDATE program_rollup SET affiliate_count = affiliate_count + 1 WHERE program_id = NEW.program_id;
  UPDATE kpi_rollup SET version = version + 1, active_affiliates = active_affiliates + (NEW.status = 'active'), pending_affiliates = pending_affiliates + (NEW.status = 'pending') WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_affiliates_au AFTER UPDATE ON affiliates BEGIN
  UPDATE program_rollup SET affiliate_count = affiliate_count - 1 WHERE program_id = OLD.program_id AND OLD.program_id != NEW.program_id;
  UPDATE program_rollup SET affiliate_count = affiliate_count + 1 WHERE program_id = NEW.program_id AND OLD.program_id != NEW.program_id;
  UPDATE affiliate_rollup SET version = version + 1 WHERE affiliate_id = NEW.id;
  UPDATE kpi_rollup SET version = version + 1,
    active_affiliates = active_affiliates + (NEW.status = 'active') - (OLD.status = 'active'),
    pending_affiliates = pending_affiliates + (NEW.status = 'pending') - (OLD.status = 'pending') WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_affiliates_ad AFTER DELETE ON affiliates BEGIN
  UPDATE program_rollup SET affiliate_count = affiliate_count - 1 WHERE program_id = OLD.program_id;
  UPDATE kpi_rollup SET version = version + 1, active_affiliates = active_affiliates - (OLD.status = 'active'), pending_affiliates = pending_affiliates - (OLD.status = 'pending') WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_clicks_ai AFTER INSERT ON clicks BEGIN
  UPDATE affiliate_rollup SET version = version + 1, click_count = click_count + 1, valid_click_count = valid_click_count + (NEW.is_suspicious = 0) WHERE affiliate_id = NEW.affiliate_id;
  UPDATE kpi_rollup SET version = version + 1, valid_clicks = valid_clicks + (NEW.is_suspicious = 0) WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_clicks_ad AFTER DELETE ON clicks BEGIN
  UPDATE affiliate_rollup SET version = version + 1, click_count = click_count - 1, valid_click_count = valid_click_count - (OLD.is_suspicious = 0) WHERE affiliate_id = OLD.affiliate_id;
  UPDATE kpi_rollup SET version = version + 1, valid_clicks = valid_clicks - (OLD.is_suspicious = 0) WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_referrals_ai AFTER INSERT ON referrals BEGIN
  UPDATE affiliate_rollup SET version = version + 1, signup_count = signup_count + 1, conversion_count = conversion_count + (NEW.status = 'converted') WHERE affiliate_id = NEW.affiliate_id;
  UPDATE kpi_rollup SET version = version + 1, total_conversions = total_conversions + (NEW.status = 'converted') WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_referrals_au AFTER UPDATE OF status ON referrals BEGIN
  UPDATE affiliate_rollup SET version = version + 1, conversion_count = conversion_count + (NEW.status = 'converted') - (OLD.status = 'converted') WHERE affiliate_id = NEW.affiliate_id;
  UPDATE kpi_rollup SET version = version + 1, total_conversions = total_conversions + (NEW.status = 'converted') - (OLD.status = 'converted') WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_referrals_ad AFTER DELETE ON referrals BEGIN
  UPDATE affiliate_rollup SET version = version + 1, signup_count = signup_count - 1, conversion_count = conversion_count - (OLD.status = 'converted') WHERE affiliate_id = OLD.affiliate_id;
  UPDATE kpi_rollup SET version = version + 1, total_conversions = total_conversions - (OLD.status = 'converted') WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_fraud_ai AFTER INSERT ON fraud_events BEGIN
  UPDATE affiliate_rollup SET version = version + 1, fraud_flag_count = fraud_flag_count + 1 WHERE NEW.affiliate_id IS NOT NULL AND affiliate_id = NEW.affiliate_id;
  UPDATE kpi_rollup SET version = version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_fraud_ad AFTER DELETE ON fraud_events BEGIN
  UPDATE affiliate_rollup SET version = version + 1, fraud_flag_count = fraud_flag_count - 1 WHERE OLD.affiliate_id IS NOT NULL AND affiliate_id = OLD.affiliate_id;
  UPDATE kpi_rollup SET version = version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_commissions_ai AFTER INSERT ON commissions BEGIN
  UPDATE kpi_rollup SET version = version + 1,
    total_revenue_cents = total_revenue_cents + ${REV_EXPR('NEW')},
    pending_commissions_cents = pending_commissions_cents + ${NET_STATUS('NEW', "IN ('pending','approved')")},
    paid_out_cents = paid_out_cents + ${NET_STATUS('NEW', "= 'paid'")},
    total_clawed_back_cents = total_clawed_back_cents + NEW.clawed_back_cents,
    flagged_commissions = flagged_commissions + (NEW.status = 'flagged') WHERE id = 1;
  UPDATE affiliate_rollup SET version = version + 1,
    driven_revenue_cents = driven_revenue_cents + ${REV_EXPR('NEW')},
    pending_only_cents = pending_only_cents + ${NET_STATUS('NEW', "= 'pending'")},
    approved_only_cents = approved_only_cents + ${NET_STATUS('NEW', "= 'approved'")},
    paid_commission_cents = paid_commission_cents + ${NET_STATUS('NEW', "= 'paid'")} WHERE affiliate_id = NEW.affiliate_id;
  UPDATE program_rollup SET net_revenue_cents = net_revenue_cents + ${PROG_REV_EXPR('NEW')} WHERE program_id = NEW.program_id;
  UPDATE payout_rollup SET commission_count = commission_count + 1 WHERE NEW.payout_id IS NOT NULL AND payout_id = NEW.payout_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_commissions_au AFTER UPDATE ON commissions BEGIN
  UPDATE kpi_rollup SET version = version + 1,
    total_revenue_cents = total_revenue_cents + ${REV_EXPR('NEW')} - ${REV_EXPR('OLD')},
    pending_commissions_cents = pending_commissions_cents + ${NET_STATUS('NEW', "IN ('pending','approved')")} - ${NET_STATUS('OLD', "IN ('pending','approved')")},
    paid_out_cents = paid_out_cents + ${NET_STATUS('NEW', "= 'paid'")} - ${NET_STATUS('OLD', "= 'paid'")},
    total_clawed_back_cents = total_clawed_back_cents + NEW.clawed_back_cents - OLD.clawed_back_cents,
    flagged_commissions = flagged_commissions + (NEW.status = 'flagged') - (OLD.status = 'flagged') WHERE id = 1;
  UPDATE affiliate_rollup SET version = version + 1,
    driven_revenue_cents = driven_revenue_cents + ${REV_EXPR('NEW')} - ${REV_EXPR('OLD')},
    pending_only_cents = pending_only_cents + ${NET_STATUS('NEW', "= 'pending'")} - ${NET_STATUS('OLD', "= 'pending'")},
    approved_only_cents = approved_only_cents + ${NET_STATUS('NEW', "= 'approved'")} - ${NET_STATUS('OLD', "= 'approved'")},
    paid_commission_cents = paid_commission_cents + ${NET_STATUS('NEW', "= 'paid'")} - ${NET_STATUS('OLD', "= 'paid'")} WHERE affiliate_id = NEW.affiliate_id;
  UPDATE program_rollup SET net_revenue_cents = net_revenue_cents + ${PROG_REV_EXPR('NEW')} - ${PROG_REV_EXPR('OLD')} WHERE program_id = NEW.program_id;
  UPDATE payout_rollup SET commission_count = commission_count - 1 WHERE OLD.payout_id IS NOT NULL AND (NEW.payout_id IS NULL OR NEW.payout_id != OLD.payout_id) AND payout_id = OLD.payout_id;
  UPDATE payout_rollup SET commission_count = commission_count + 1 WHERE NEW.payout_id IS NOT NULL AND (OLD.payout_id IS NULL OR NEW.payout_id != OLD.payout_id) AND payout_id = NEW.payout_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_commissions_ad AFTER DELETE ON commissions BEGIN
  UPDATE kpi_rollup SET version = version + 1,
    total_revenue_cents = total_revenue_cents - ${REV_EXPR('OLD')},
    pending_commissions_cents = pending_commissions_cents - ${NET_STATUS('OLD', "IN ('pending','approved')")},
    paid_out_cents = paid_out_cents - ${NET_STATUS('OLD', "= 'paid'")},
    total_clawed_back_cents = total_clawed_back_cents - OLD.clawed_back_cents,
    flagged_commissions = flagged_commissions - (OLD.status = 'flagged') WHERE id = 1;
  UPDATE affiliate_rollup SET version = version + 1,
    driven_revenue_cents = driven_revenue_cents - ${REV_EXPR('OLD')},
    pending_only_cents = pending_only_cents - ${NET_STATUS('OLD', "= 'pending'")},
    approved_only_cents = approved_only_cents - ${NET_STATUS('OLD', "= 'approved'")},
    paid_commission_cents = paid_commission_cents - ${NET_STATUS('OLD', "= 'paid'")} WHERE affiliate_id = OLD.affiliate_id;
  UPDATE program_rollup SET net_revenue_cents = net_revenue_cents - ${PROG_REV_EXPR('OLD')} WHERE program_id = OLD.program_id;
  UPDATE payout_rollup SET commission_count = commission_count - 1 WHERE OLD.payout_id IS NOT NULL AND payout_id = OLD.payout_id;
END;
`;

const stmtCache = new WeakMap<Database.Database, Map<string, Database.Statement>>();
let dbInstance: Database.Database | null = null;
let currentDbPath: string | null = null;

export function stmt(db: Database.Database, sql: string): Database.Statement {
  let map = stmtCache.get(db);
  if (!map) stmtCache.set(db, (map = new Map()));
  let cached = map.get(sql);
  if (!cached) map.set(sql, (cached = db.prepare(sql)));
  return cached;
}

export const hashApiKey = (rawKey: string) => crypto.createHash('sha256').update(rawKey).digest('hex');
export const generateId = (prefix: string) => `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
const daysAgo = (days: number, hrs = 0) => new Date(Date.now() - days * 86_400_000 - hrs * 3_600_000).toISOString();

function syncRollupsIfNeeded(db: Database.Database): void {
  const progs = (db.prepare('SELECT COUNT(*) as c FROM programs').get() as { c: number }).c;
  const rolls = (db.prepare('SELECT COUNT(*) as c FROM program_rollup').get() as { c: number }).c;
  if (progs === 0 || rolls === progs) return;
  db.transaction(() => {
    db.exec(`
      DELETE FROM program_rollup; DELETE FROM affiliate_rollup; DELETE FROM payout_rollup;
      INSERT INTO program_rollup(program_id, affiliate_count, net_revenue_cents)
      SELECT p.id, (SELECT COUNT(*) FROM affiliates a WHERE a.program_id = p.id),
        (SELECT COALESCE(SUM(c.gross_amount_cents - c.refunded_gross_cents), 0) FROM commissions c WHERE c.program_id = p.id AND c.status NOT IN ('blocked','reversed'))
      FROM programs p;
      INSERT INTO affiliate_rollup(affiliate_id, click_count, valid_click_count, signup_count, conversion_count, driven_revenue_cents, pending_only_cents, approved_only_cents, paid_commission_cents, fraud_flag_count)
      SELECT a.id,
        (SELECT COUNT(*) FROM clicks cl WHERE cl.affiliate_id = a.id),
        (SELECT COUNT(*) FROM clicks cl WHERE cl.affiliate_id = a.id AND cl.is_suspicious = 0),
        (SELECT COUNT(*) FROM referrals r WHERE r.affiliate_id = a.id),
        (SELECT COUNT(*) FROM referrals r WHERE r.affiliate_id = a.id AND r.status = 'converted'),
        (SELECT COALESCE(SUM(c.gross_amount_cents - c.refunded_gross_cents), 0) FROM commissions c WHERE c.affiliate_id = a.id AND c.status != 'blocked'),
        (SELECT COALESCE(SUM(c.commission_cents - c.clawed_back_cents), 0) FROM commissions c WHERE c.affiliate_id = a.id AND c.status = 'pending'),
        (SELECT COALESCE(SUM(c.commission_cents - c.clawed_back_cents), 0) FROM commissions c WHERE c.affiliate_id = a.id AND c.status = 'approved'),
        (SELECT COALESCE(SUM(c.commission_cents - c.clawed_back_cents), 0) FROM commissions c WHERE c.affiliate_id = a.id AND c.status = 'paid'),
        (SELECT COUNT(*) FROM fraud_events fe WHERE fe.affiliate_id = a.id)
      FROM affiliates a;
      INSERT INTO payout_rollup(payout_id, commission_count)
      SELECT pay.id, (SELECT COUNT(*) FROM commissions c WHERE c.payout_id = pay.id) FROM payouts pay;
      UPDATE kpi_rollup SET
        total_revenue_cents = (SELECT COALESCE(SUM(gross_amount_cents - refunded_gross_cents), 0) FROM commissions WHERE status != 'blocked'),
        pending_commissions_cents = (SELECT COALESCE(SUM(commission_cents - clawed_back_cents), 0) FROM commissions WHERE status IN ('pending','approved')),
        paid_out_cents = (SELECT COALESCE(SUM(commission_cents - clawed_back_cents), 0) FROM commissions WHERE status = 'paid'),
        total_clawed_back_cents = (SELECT COALESCE(SUM(clawed_back_cents), 0) FROM commissions),
        active_affiliates = (SELECT COUNT(*) FROM affiliates WHERE status = 'active'),
        pending_affiliates = (SELECT COUNT(*) FROM affiliates WHERE status = 'pending'),
        valid_clicks = (SELECT COUNT(*) FROM clicks WHERE is_suspicious = 0),
        total_conversions = (SELECT COUNT(*) FROM referrals WHERE status = 'converted'),
        flagged_commissions = (SELECT COUNT(*) FROM commissions WHERE status = 'flagged')
      WHERE id = 1;
    `);
  })();
}

function seedDemoData(db: Database.Database): void {
  if ((db.prepare('SELECT COUNT(*) as c FROM programs').get() as { c: number }).c > 0) return;
  db.transaction(() => {
    const insProg = db.prepare(`INSERT INTO programs (id,slug,name,product_url,commission_type,commission_bps,fixed_commission_cents,recurring_months,cookie_window_days,min_payout_cents,auto_approve_affiliates,block_same_domain,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'active', ?)`);
    insProg.run('prog_pulseflow', 'pulseflow', 'PulseFlow Pro — 30% Recurring', 'https://pulseflow.app', 'percentage', 3000, 0, 12, 60, 5000, 1, 1, daysAgo(45));
    insProg.run('prog_bounty', 'pulseflow-annual', 'PulseFlow Enterprise Bounty', 'https://pulseflow.app/enterprise', 'fixed', 0, 10000, null, 90, 5000, 0, 1, daysAgo(30));

    const insAff = db.prepare(`INSERT INTO affiliates (id,program_id,code,name,email,payout_method,payout_details,portal_access_key,status,signup_ip_hash,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    for (const [id, pid, code, name, email, m, det, key, st, ip, age] of [
      ['aff_sarah', 'prog_pulseflow', 'sarah', 'Sarah Chen', 'sarah@buildwithsarah.dev', 'wise', 'sarah@buildwithsarah.dev (USD)', 'shair_pk_sarah_demo_key', 'active', '203.0.113.10', 40],
      ['aff_marcus', 'prog_pulseflow', 'marcus', 'Marcus Rivera', 'marcus@saasweekly.io', 'stripe_connect', 'acct_1MarcusDemoConnect', 'shair_pk_marcus_demo_key', 'active', '203.0.113.22', 35],
      ['aff_elena', 'prog_pulseflow', 'elena', 'Elena Rostova', 'elena@indiecraft.co', 'paypal', 'elena@indiecraft.co', 'shair_pk_elena_demo_key', 'active', '203.0.113.34', 22],
      ['aff_devweekly', 'prog_bounty', 'devweekly', 'DevWeekly Newsletter', 'sponsors@devweekly.news', 'wise', 'billing@devweekly.news (USD)', 'shair_pk_devweekly_demo_key', 'pending', '203.0.113.45', 4],
      ['aff_kyle', 'prog_pulseflow', 'kyle', 'Kyle Vance', 'kyle@northstar-labs.io', 'paypal', 'kyle@northstar-labs.io', 'shair_pk_kyle_demo_key', 'active', '203.0.113.99', 15],
    ] as const) {
      insAff.run(id, pid, code, name, email, m, det, key, st, hashIpAddress(ip), daysAgo(age));
    }

    const insClick = db.prepare(`INSERT INTO clicks (id,program_id,affiliate_id,affiliate_code,visitor_id,ip_hash,user_agent,referrer_url,landing_url,is_suspicious,created_at) VALUES (?,'prog_pulseflow',?,?,?,?,'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',?,?,0,?)`);
    let seq = 1;
    for (const [affId, code, count, ref] of [
      ['aff_sarah', 'sarah', 48, 'https://youtube.com/@buildwithsarah'],
      ['aff_marcus', 'marcus', 36, 'https://saasweekly.io/issue-142'],
      ['aff_elena', 'elena', 21, 'https://x.com/elenarostova'],
      ['aff_kyle', 'kyle', 9, 'https://northstar-labs.io/tools'],
    ] as const) {
      for (let i = 0; i < count; i++) {
        insClick.run(`clk_seed_${seq++}`, affId, code, `vis_${code}_${i + 1}`, hashIpAddress(`198.51.100.${(seq % 220) + 1}`), ref, `https://pulseflow.app/?via=${code}`, daysAgo(Math.max(1, 30 - (i % 29)), i % 18));
      }
    }

    const insRef = db.prepare(`INSERT INTO referrals (id,program_id,affiliate_id,visitor_id,stripe_customer_id,customer_email,status,created_at) VALUES (?,'prog_pulseflow',?,?,?,?,?,?)`);
    for (const r of [
      ['ref_01', 'aff_sarah', 'vis_sarah_1', 'cus_acme_01', 'cto@acmedesign.io', 'converted', daysAgo(28)],
      ['ref_02', 'aff_sarah', 'vis_sarah_2', 'cus_lumen_02', 'ops@lumenhq.com', 'converted', daysAgo(18)],
      ['ref_03', 'aff_sarah', 'vis_sarah_3', 'cus_kestrel_03', 'billing@kestrel.ai', 'converted', daysAgo(7)],
      ['ref_04', 'aff_marcus', 'vis_marcus_1', 'cus_verge_04', 'founder@vergeops.co', 'converted', daysAgo(26)],
      ['ref_05', 'aff_marcus', 'vis_marcus_2', 'cus_forma_05', 'finance@formastudio.dev', 'converted', daysAgo(9)],
      ['ref_06', 'aff_elena', 'vis_elena_1', 'cus_oak_06', 'maya@oaknotes.app', 'converted', daysAgo(12)],
      ['ref_07', 'aff_kyle', 'vis_kyle_1', 'cus_ns_07', 'team@northstar-labs.io', 'flagged', daysAgo(3)],
    ] as const) insRef.run(...r);

    const insPay = db.prepare(`INSERT INTO payouts (id,program_id,affiliate_id,amount_cents,currency,method,reference_note,status,created_at,paid_at) VALUES (?,'prog_pulseflow',?,?,'usd',?,?,'paid',?,?)`);
    insPay.run('pay_seed_01', 'aff_sarah', 29700, 'wise', 'WISE-BATCH-2026-11', daysAgo(14), daysAgo(14));
    insPay.run('pay_seed_02', 'aff_marcus', 14700, 'stripe_connect', 'TR_STRIPE_2026_11', daysAgo(14), daysAgo(14));

    const insComm = db.prepare(`INSERT INTO commissions (id,program_id,affiliate_id,referral_id,stripe_event_id,stripe_invoice_id,stripe_charge_id,stripe_subscription_id,customer_email,currency,gross_amount_cents,commission_cents,clawed_back_cents,refunded_gross_cents,status,fraud_flags_json,payout_id,created_at,updated_at) VALUES (?,'prog_pulseflow',?,?,?,?,?,?,?,'usd',?,?,?,?,?,?,?,?,?)`);
    const flagJson = JSON.stringify([{ code: 'self_referral_domain', severity: 'high', message: 'Same-company domain detected (@northstar-labs.io) between customer and affiliate "kyle".' }]);
    for (const c of [
      ['com_seed_01', 'aff_sarah', 'ref_01', 'evt_seed_01', 'in_seed_01', 'ch_seed_01', 'sub_acme_01', 'cto@acmedesign.io', 99000, 29700, 0, 0, 'paid', '[]', 'pay_seed_01', daysAgo(28), daysAgo(14)],
      ['com_seed_02', 'aff_sarah', 'ref_02', 'evt_seed_02', 'in_seed_02', 'ch_seed_02', 'sub_lumen_02', 'ops@lumenhq.com', 49000, 14700, 0, 0, 'approved', '[]', null, daysAgo(18), daysAgo(10)],
      ['com_seed_03', 'aff_sarah', 'ref_03', 'evt_seed_03', 'in_seed_03', 'ch_seed_03', 'sub_kestrel_03', 'billing@kestrel.ai', 29900, 8970, 0, 0, 'pending', '[]', null, daysAgo(7), daysAgo(7)],
      ['com_seed_04', 'aff_marcus', 'ref_04', 'evt_seed_04', 'in_seed_04', 'ch_seed_04', 'sub_verge_04', 'founder@vergeops.co', 49000, 14700, 0, 0, 'paid', '[]', 'pay_seed_02', daysAgo(26), daysAgo(14)],
      ['com_seed_05', 'aff_marcus', 'ref_05', 'evt_seed_05', 'in_seed_05', 'ch_seed_05', 'sub_forma_05', 'finance@formastudio.dev', 79000, 23700, 0, 0, 'pending', '[]', null, daysAgo(9), daysAgo(9)],
      ['com_seed_06', 'aff_elena', 'ref_06', 'evt_seed_06', 'in_seed_06', 'ch_seed_06', 'sub_oak_06', 'maya@oaknotes.app', 30000, 9000, 3000, 10000, 'pending', '[]', null, daysAgo(12), daysAgo(5)],
      ['com_seed_07', 'aff_kyle', 'ref_07', 'evt_seed_07', 'in_seed_07', 'ch_seed_07', 'sub_ns_07', 'team@northstar-labs.io', 19900, 5970, 0, 0, 'flagged', flagJson, null, daysAgo(3), daysAgo(3)],
    ] as const) insComm.run(...c);

    const insEvt = db.prepare(`INSERT INTO webhook_events (stripe_event_id,event_type,processed_at,status,summary_json) VALUES (?,'invoice.paid',?,'processed','{"seeded":true}')`);
    for (let i = 1; i <= 7; i++) insEvt.run(`evt_seed_0${i}`, daysAgo(30 - i * 3));

    const insFraud = db.prepare(`INSERT INTO fraud_events (id,program_id,affiliate_id,event_type,severity,reason,metadata_json,created_at) VALUES (?,'prog_pulseflow','aff_kyle',?,?,?,?,?)`);
    insFraud.run('frd_seed_01', 'self_referral_domain', 'high', 'Same-company domain detected (@northstar-labs.io) between customer and affiliate "kyle".', JSON.stringify({ customerEmail: 'team@northstar-labs.io', affiliateEmail: 'kyle@northstar-labs.io' }), daysAgo(3));
    insFraud.run('frd_seed_02', 'self_referral_email', 'critical', 'Self-referral blocked: customer email matches affiliate email (kyle@northstar-labs.io).', JSON.stringify({ customerEmail: 'kyle+test@northstar-labs.io', stripeEventId: 'evt_seed_blocked_01' }), daysAgo(6));

    const defaultKey = process.env.SHAIR_BOOTSTRAP_API_KEY || 'shair_live_demo_admin_key_9f8e7d6c';
    db.prepare(`INSERT INTO api_keys (id,name,key_prefix,key_hash,scope,last_used_at,created_at) VALUES ('key_seed_admin','Default Backend Integration Key',?,?,'admin',NULL,?)`).run(defaultKey.slice(0, 14), hashApiKey(defaultKey), daysAgo(45));
  })();
}

function configureDb(db: Database.Database, isMemory: boolean): void {
  if (!isMemory) {
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
  }
  db.pragma('temp_store = MEMORY');
  db.pragma('cache_size = -16000');
  db.pragma('foreign_keys = ON');
  db.pragma('recursive_triggers = ON');
  db.exec(SCHEMA_SQL);
  syncRollupsIfNeeded(db);
}

export function getDb(overridePath?: string): Database.Database {
  const defaultPath = process.env.VERCEL ? path.join('/tmp', 'shair', 'shair.db') : path.join(process.cwd(), 'data', 'shair.db');
  const targetPath = overridePath || process.env.SHAIR_DB_PATH || defaultPath;
  if (dbInstance && currentDbPath === targetPath) return dbInstance;
  closeDb();
  const isMemory = targetPath === ':memory:';
  if (!isMemory) fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const db = new Database(targetPath);
  configureDb(db, isMemory);
  if (process.env.SHAIR_SEED !== 'false' && !isMemory) seedDemoData(db);
  dbInstance = db;
  currentDbPath = targetPath;
  return db;
}

export function initTestDb(seed = false): Database.Database {
  closeDb();
  const db = new Database(':memory:');
  configureDb(db, true);
  if (seed) seedDemoData(db);
  dbInstance = db;
  currentDbPath = ':memory:';
  process.env.SHAIR_DB_PATH = ':memory:';
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    try { dbInstance.close(); } catch { /* ignore */ }
    dbInstance = null;
    currentDbPath = null;
  }
}
