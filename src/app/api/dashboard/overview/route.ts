import type Database from 'better-sqlite3';
import { NextRequest, NextResponse } from 'next/server';
import { getEnterpriseCapabilities } from '@ee/index';
import { requireAdminAuth } from '@/lib/auth';
import { getDb, stmt } from '@/lib/db';

const overviewCache = new WeakMap<Database.Database, { key: string; body: string }>();

export async function GET(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const db = getDb();
  const totals = stmt(db, 'SELECT * FROM kpi_rollup WHERE id = 1').get() as {
    version: number;
    total_revenue_cents: number;
    pending_commissions_cents: number;
    paid_out_cents: number;
    total_clawed_back_cents: number;
    active_affiliates: number;
    pending_affiliates: number;
    valid_clicks: number;
    total_conversions: number;
    flagged_commissions: number;
  };
  const enterprise = getEnterpriseCapabilities();
  const dataVer = db.pragma('data_version', { simple: true }) as number;
  const cacheKey = `${dataVer}:${totals.version}:${enterprise.tier}:${enterprise.customPortalDomain ?? ''}`;
  const hit = overviewCache.get(db);
  if (hit && hit.key === cacheKey) {
    return new NextResponse(hit.body, {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const programs = stmt(
    db,
    `SELECT p.*, COALESCE(pr.affiliate_count, 0) as affiliate_count,
            COALESCE(pr.net_revenue_cents, 0) as net_revenue_cents
     FROM programs p
     LEFT JOIN program_rollup pr ON pr.program_id = p.id
     ORDER BY p.created_at DESC`
  ).all();

  const affiliates = stmt(
    db,
    `SELECT a.id, a.program_id, a.code, a.name, a.email, a.payout_method, a.payout_details,
            a.status, a.created_at, p.name as program_name, p.slug as program_slug,
            COALESCE(ar.click_count, 0) as click_count,
            COALESCE(ar.conversion_count, 0) as conversion_count,
            COALESCE(ar.driven_revenue_cents, 0) as driven_revenue_cents,
            COALESCE(ar.pending_only_cents, 0) + COALESCE(ar.approved_only_cents, 0) as pending_commission_cents,
            COALESCE(ar.paid_commission_cents, 0) as paid_commission_cents,
            COALESCE(ar.fraud_flag_count, 0) as fraud_flag_count
     FROM affiliates a
     JOIN programs p ON p.id = a.program_id
     LEFT JOIN affiliate_rollup ar ON ar.affiliate_id = a.id
     ORDER BY driven_revenue_cents DESC, a.created_at DESC`
  ).all();

  const commissions = stmt(
    db,
    `SELECT c.*, a.code as affiliate_code, a.name as affiliate_name, p.name as program_name
     FROM commissions c
     JOIN affiliates a ON a.id = c.affiliate_id
     JOIN programs p ON p.id = c.program_id
     ORDER BY c.created_at DESC
     LIMIT 100`
  ).all();

  const payouts = stmt(
    db,
    `SELECT pay.*, a.code as affiliate_code, a.name as affiliate_name, a.email as affiliate_email,
            a.payout_details, COALESCE(pr.commission_count, 0) as commission_count
     FROM payouts pay
     JOIN affiliates a ON a.id = pay.affiliate_id
     LEFT JOIN payout_rollup pr ON pr.payout_id = pay.id
     ORDER BY pay.paid_at DESC
     LIMIT 50`
  ).all();

  const fraudEvents = stmt(
    db,
    `SELECT fe.*, a.code as affiliate_code, a.name as affiliate_name
     FROM fraud_events fe
     LEFT JOIN affiliates a ON a.id = fe.affiliate_id
     ORDER BY fe.created_at DESC
     LIMIT 40`
  ).all();

  const apiKeys = stmt(
    db,
    'SELECT id, name, key_prefix, scope, last_used_at, created_at FROM api_keys ORDER BY created_at DESC'
  ).all();

  const body = JSON.stringify({
    kpis: {
      totalRevenueCents: totals.total_revenue_cents,
      pendingCommissionsCents: totals.pending_commissions_cents,
      paidOutCents: totals.paid_out_cents,
      totalClawedBackCents: totals.total_clawed_back_cents,
      activeAffiliates: totals.active_affiliates,
      pendingAffiliates: totals.pending_affiliates,
      validClicks: totals.valid_clicks,
      totalConversions: totals.total_conversions,
      conversionRate: totals.valid_clicks > 0 ? totals.total_conversions / totals.valid_clicks : 0,
      flaggedCommissions: totals.flagged_commissions,
    },
    programs,
    affiliates,
    commissions,
    payouts,
    fraudEvents,
    apiKeys,
    enterprise,
  });

  overviewCache.set(db, { key: cacheKey, body });
  return new NextResponse(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
}
