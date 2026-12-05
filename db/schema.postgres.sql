-- Shair Production PostgreSQL Schema (100% parity with SQLite local engine)
-- Monetary amounts are stored strictly as BIGINT integer cents to prevent floating-point drift.

CREATE TABLE IF NOT EXISTS programs (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  product_url TEXT NOT NULL,
  commission_type TEXT NOT NULL CHECK (commission_type IN ('percentage', 'fixed')),
  commission_bps INTEGER NOT NULL DEFAULT 3000 CHECK (commission_bps >= 0 AND commission_bps <= 10000),
  fixed_commission_cents BIGINT NOT NULL DEFAULT 0 CHECK (fixed_commission_cents >= 0),
  recurring_months INTEGER NULL CHECK (recurring_months IS NULL OR recurring_months >= 1),
  cookie_window_days INTEGER NOT NULL DEFAULT 60 CHECK (cookie_window_days >= 1 AND cookie_window_days <= 365),
  min_payout_cents BIGINT NOT NULL DEFAULT 5000 CHECK (min_payout_cents >= 0),
  auto_approve_affiliates BOOLEAN NOT NULL DEFAULT TRUE,
  block_same_domain BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  is_suspicious BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clicks_affiliate_created ON clicks(affiliate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_clicks_ip_created ON clicks(ip_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  visitor_id TEXT NULL,
  stripe_customer_id TEXT NULL,
  customer_email TEXT NULL,
  status TEXT NOT NULL DEFAULT 'lead' CHECK (status IN ('lead', 'converted', 'churned', 'flagged')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referrals_stripe_customer ON referrals(stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_customer_email ON referrals(customer_email);
CREATE INDEX IF NOT EXISTS idx_referrals_affiliate ON referrals(affiliate_id);

CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  affiliate_id TEXT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'usd',
  method TEXT NOT NULL DEFAULT 'wise',
  reference_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'processing')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  gross_amount_cents BIGINT NOT NULL CHECK (gross_amount_cents >= 0),
  commission_cents BIGINT NOT NULL CHECK (commission_cents >= 0),
  clawed_back_cents BIGINT NOT NULL DEFAULT 0 CHECK (clawed_back_cents >= 0 AND clawed_back_cents <= commission_cents),
  refunded_gross_cents BIGINT NOT NULL DEFAULT 0 CHECK (refunded_gross_cents >= 0 AND refunded_gross_cents <= gross_amount_cents),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'reversed', 'flagged', 'blocked')),
  fraud_flags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  payout_id TEXT NULL REFERENCES payouts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (status != 'paid' OR payout_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_commissions_invoice_unique
  ON commissions(stripe_invoice_id) WHERE stripe_invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_commissions_charge ON commissions(stripe_charge_id);
CREATE INDEX IF NOT EXISTS idx_commissions_subscription ON commissions(stripe_subscription_id);
CREATE INDEX IF NOT EXISTS idx_commissions_affiliate ON commissions(affiliate_id);
CREATE INDEX IF NOT EXISTS idx_commissions_created_at ON commissions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_commissions_payout_id ON commissions(payout_id) WHERE payout_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pending_refunds (
  stripe_event_id TEXT PRIMARY KEY,
  stripe_charge_id TEXT NULL,
  stripe_invoice_id TEXT NULL,
  amount_refunded_cents BIGINT NULL CHECK (amount_refunded_cents IS NULL OR amount_refunded_cents >= 0),
  is_void BOOLEAN NOT NULL DEFAULT FALSE,
  applied_commission_id TEXT NULL REFERENCES commissions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webhook_events (
  stripe_event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS fraud_events (
  id TEXT PRIMARY KEY,
  program_id TEXT NULL REFERENCES programs(id) ON DELETE SET NULL,
  affiliate_id TEXT NULL REFERENCES affiliates(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  reason TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fraud_events_created ON fraud_events(created_at DESC);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL DEFAULT 'admin' CHECK (scope IN ('admin', 'public')),
  last_used_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
