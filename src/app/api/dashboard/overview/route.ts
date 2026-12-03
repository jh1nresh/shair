import { NextRequest, NextResponse } from 'next/server';
import { getEnterpriseCapabilities } from '@ee/index';
import { requireAdminAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function GET(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const db = getDb();

  const programs = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM affiliates a WHERE a.program_id = p.id) as affiliate_count,
        (SELECT COALESCE(SUM(c.gross_amount_cents - c.refunded_gross_cents), 0)
         FROM commissions c WHERE c.program_id = p.id AND c.status NOT IN ('blocked', 'reversed')) as net_revenue_cents
       FROM programs p
       ORDER BY p.created_at DESC`
    )
    .all();

  const affiliates = db
    .prepare(
      `SELECT a.id, a.program_id, a.code, a.name, a.email, a.payout_method, a.payout_details,
              a.status, a.created_at, p.name as program_name, p.slug as program_slug,
              (SELECT COUNT(*) FROM clicks cl WHERE cl.affiliate_id = a.id) as click_count,
              (SELECT COUNT(*) FROM referrals r WHERE r.affiliate_id = a.id AND r.status = 'converted') as conversion_count,
              (SELECT COALESCE(SUM(c.gross_amount_cents - c.refunded_gross_cents), 0)
               FROM commissions c WHERE c.affiliate_id = a.id AND c.status NOT IN ('blocked')) as driven_revenue_cents,
              (SELECT COALESCE(SUM(c.commission_cents - c.clawed_back_cents), 0)
               FROM commissions c WHERE c.affiliate_id = a.id AND c.status IN ('pending', 'approved')) as pending_commission_cents,
              (SELECT COALESCE(SUM(c.commission_cents - c.clawed_back_cents), 0)
               FROM commissions c WHERE c.affiliate_id = a.id AND c.status = 'paid') as paid_commission_cents,
              (SELECT COUNT(*) FROM fraud_events fe WHERE fe.affiliate_id = a.id) as fraud_flag_count
       FROM affiliates a
       JOIN programs p ON p.id = a.program_id
       ORDER BY driven_revenue_cents DESC, a.created_at DESC`
    )
    .all();

  const commissions = db
    .prepare(
      `SELECT c.*, a.code as affiliate_code, a.name as affiliate_name, p.name as program_name
       FROM commissions c
       JOIN affiliates a ON a.id = c.affiliate_id
       JOIN programs p ON p.id = c.program_id
       ORDER BY c.created_at DESC
       LIMIT 100`
    )
    .all();

  const payouts = db
    .prepare(
      `SELECT pay.*, a.code as affiliate_code, a.name as affiliate_name, a.email as affiliate_email,
              a.payout_details,
              (SELECT COUNT(*) FROM commissions c WHERE c.payout_id = pay.id) as commission_count
       FROM payouts pay
       JOIN affiliates a ON a.id = pay.affiliate_id
       ORDER BY pay.paid_at DESC
       LIMIT 50`
    )
    .all();

  const fraudEvents = db
    .prepare(
      `SELECT fe.*, a.code as affiliate_code, a.name as affiliate_name
       FROM fraud_events fe
       LEFT JOIN affiliates a ON a.id = fe.affiliate_id
       ORDER BY fe.created_at DESC
       LIMIT 40`
    )
    .all();

  const apiKeys = db
    .prepare(
      `SELECT id, name, key_prefix, scope, last_used_at, created_at
       FROM api_keys
       ORDER BY created_at DESC`
    )
    .all();

  // Compute top-level KPIs from exact integer cents
  const totals = db
    .prepare(
      `SELECT
        (SELECT COALESCE(SUM(gross_amount_cents - refunded_gross_cents), 0)
         FROM commissions WHERE status NOT IN ('blocked')) as total_revenue_cents,
        (SELECT COALESCE(SUM(commission_cents - clawed_back_cents), 0)
         FROM commissions WHERE status IN ('pending', 'approved')) as pending_commissions_cents,
        (SELECT COALESCE(SUM(commission_cents - clawed_back_cents), 0)
         FROM commissions WHERE status = 'paid') as paid_out_cents,
        (SELECT COALESCE(SUM(clawed_back_cents), 0)
         FROM commissions) as total_clawed_back_cents,
        (SELECT COUNT(*) FROM affiliates WHERE status = 'active') as active_affiliates,
        (SELECT COUNT(*) FROM affiliates WHERE status = 'pending') as pending_affiliates,
        (SELECT COUNT(*) FROM clicks WHERE is_suspicious = 0) as valid_clicks,
        (SELECT COUNT(*) FROM referrals WHERE status = 'converted') as total_conversions,
        (SELECT COUNT(*) FROM commissions WHERE status = 'flagged') as flagged_commissions`
    )
    .get() as {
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

  const conversionRate =
    totals.valid_clicks > 0 ? totals.total_conversions / totals.valid_clicks : 0;

  return NextResponse.json({
    kpis: {
      totalRevenueCents: totals.total_revenue_cents,
      pendingCommissionsCents: totals.pending_commissions_cents,
      paidOutCents: totals.paid_out_cents,
      totalClawedBackCents: totals.total_clawed_back_cents,
      activeAffiliates: totals.active_affiliates,
      pendingAffiliates: totals.pending_affiliates,
      validClicks: totals.valid_clicks,
      totalConversions: totals.total_conversions,
      conversionRate,
      flaggedCommissions: totals.flagged_commissions,
    },
    programs,
    affiliates,
    commissions,
    payouts,
    fraudEvents,
    apiKeys,
    enterprise: getEnterpriseCapabilities(),
  });
}
