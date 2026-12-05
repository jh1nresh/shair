import type Database from 'better-sqlite3';
import { NextRequest, NextResponse } from 'next/server';
import { getEnterpriseCapabilities } from '@ee/index';
import { requirePartnerAuth } from '@/lib/auth';
import { getDb, stmt, type AffiliateRow, type ProgramRow } from '@/lib/db';
import { sanitizeAffiliateCode } from '@/lib/sanitize';

const portalCache = new WeakMap<Database.Database, Map<string, { key: string; body: string }>>();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = sanitizeAffiliateCode(rawCode);
  if (!code) return NextResponse.json({ error: 'Invalid partner code.' }, { status: 400 });

  const auth = requirePartnerAuth(request, code);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const db = getDb();
  const row = stmt(
    db,
    `SELECT a.id, a.program_id, a.code, a.name, a.email, a.payout_method, a.payout_details,
            a.status, a.created_at,
            p.slug as prog_slug, p.name as prog_name, p.product_url as prog_product_url,
            p.commission_type as prog_commission_type, p.commission_bps as prog_commission_bps,
            p.fixed_commission_cents as prog_fixed_commission_cents,
            p.recurring_months as prog_recurring_months,
            p.cookie_window_days as prog_cookie_window_days,
            p.min_payout_cents as prog_min_payout_cents,
            COALESCE(ar.version, 0) as ar_ver,
            COALESCE(ar.valid_click_count, 0) as clicks,
            COALESCE(ar.signup_count, 0) as signups,
            COALESCE(ar.conversion_count, 0) as conversions,
            COALESCE(ar.pending_only_cents, 0) as pending_cents,
            COALESCE(ar.approved_only_cents, 0) as approved_cents,
            COALESCE(ar.paid_commission_cents, 0) as paid_cents,
            COALESCE(ar.driven_revenue_cents, 0) as driven_revenue_cents
     FROM affiliates a
     JOIN programs p ON p.id = a.program_id
     LEFT JOIN affiliate_rollup ar ON ar.affiliate_id = a.id
     WHERE a.code = ?`
  ).get(code) as
    | (Omit<AffiliateRow, 'portal_access_key' | 'signup_ip_hash'> & {
        prog_slug: string;
        prog_name: string;
        prog_product_url: string;
        prog_commission_type: ProgramRow['commission_type'];
        prog_commission_bps: number;
        prog_fixed_commission_cents: number;
        prog_recurring_months: number | null;
        prog_cookie_window_days: number;
        prog_min_payout_cents: number;
        ar_ver: number;
        clicks: number;
        signups: number;
        conversions: number;
        pending_cents: number;
        approved_cents: number;
        paid_cents: number;
        driven_revenue_cents: number;
      })
    | undefined;

  if (!row) return NextResponse.json({ error: 'Partner account not found.' }, { status: 404 });

  const enterprise = getEnterpriseCapabilities();
  const dataVer = db.pragma('data_version', { simple: true }) as number;
  const cacheKey = `${dataVer}:${row.ar_ver}:${enterprise.tier}`;
  let dbMap = portalCache.get(db);
  const hit = dbMap?.get(code);
  if (hit && hit.key === cacheKey) {
    return new NextResponse(hit.body, { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  const commissions = stmt(
    db,
    `SELECT id, stripe_invoice_id, currency, gross_amount_cents, commission_cents,
            clawed_back_cents, refunded_gross_cents, status, created_at
     FROM commissions
     WHERE affiliate_id = ? AND status != 'blocked'
     ORDER BY created_at DESC
     LIMIT 50`
  ).all(row.id);

  const payouts = stmt(
    db,
    `SELECT id, amount_cents, currency, method, reference_note, status, paid_at
     FROM payouts
     WHERE affiliate_id = ?
     ORDER BY paid_at DESC
     LIMIT 30`
  ).all(row.id);

  const body = JSON.stringify({
    affiliate: {
      id: row.id,
      program_id: row.program_id,
      code: row.code,
      name: row.name,
      email: row.email,
      payout_method: row.payout_method,
      payout_details: row.payout_details,
      status: row.status,
      created_at: row.created_at,
    },
    program: {
      id: row.program_id,
      slug: row.prog_slug,
      name: row.prog_name,
      product_url: row.prog_product_url,
      commission_type: row.prog_commission_type,
      commission_bps: row.prog_commission_bps,
      fixed_commission_cents: row.prog_fixed_commission_cents,
      recurring_months: row.prog_recurring_months,
      cookie_window_days: row.prog_cookie_window_days,
      min_payout_cents: row.prog_min_payout_cents,
    },
    referralUrl: `${row.prog_product_url.replace(/\/+$/, '')}/?via=${row.code}`,
    metrics: {
      clicks: row.clicks,
      signups: row.signups,
      conversions: row.conversions,
      conversionRate: row.clicks > 0 ? row.conversions / row.clicks : 0,
      pendingCents: row.pending_cents,
      approvedCents: row.approved_cents,
      paidCents: row.paid_cents,
      totalEarnedCents: row.pending_cents + row.approved_cents + row.paid_cents,
      drivenRevenueCents: row.driven_revenue_cents,
    },
    commissions,
    payouts,
    enterprise,
  });

  if (!dbMap) {
    dbMap = new Map();
    portalCache.set(db, dbMap);
  }
  if (dbMap.size > 200) dbMap.clear();
  dbMap.set(code, { key: cacheKey, body });

  return new NextResponse(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
}
