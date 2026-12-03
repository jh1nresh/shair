import { NextRequest, NextResponse } from 'next/server';
import { getEnterpriseCapabilities } from '@ee/index';
import { requirePartnerAuth } from '@/lib/auth';
import { getDb, type AffiliateRow, type ProgramRow } from '@/lib/db';
import { sanitizeAffiliateCode } from '@/lib/sanitize';

/**
 * Strictly isolated Affiliate Partner Portal endpoint.
 * Partner A can NEVER view Partner B's earnings, referrals, or payouts (403 Forbidden).
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = sanitizeAffiliateCode(rawCode);
  if (!code) {
    return NextResponse.json({ error: 'Invalid partner code.' }, { status: 400 });
  }

  const auth = requirePartnerAuth(request, code);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const db = getDb();
  const affiliate = db
    .prepare(
      `SELECT id, program_id, code, name, email, payout_method, payout_details, status, created_at
       FROM affiliates WHERE code = ?`
    )
    .get(code) as Omit<AffiliateRow, 'portal_access_key' | 'signup_ip_hash'> | undefined;

  if (!affiliate) {
    return NextResponse.json({ error: 'Partner account not found.' }, { status: 404 });
  }

  const program = db
    .prepare(
      `SELECT id, slug, name, product_url, commission_type, commission_bps,
              fixed_commission_cents, recurring_months, cookie_window_days, min_payout_cents
       FROM programs WHERE id = ?`
    )
    .get(affiliate.program_id) as ProgramRow;

  const stats = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM clicks WHERE affiliate_id = ? AND is_suspicious = 0) as clicks,
        (SELECT COUNT(*) FROM referrals WHERE affiliate_id = ?) as signups,
        (SELECT COUNT(*) FROM referrals WHERE affiliate_id = ? AND status = 'converted') as conversions,
        (SELECT COALESCE(SUM(commission_cents - clawed_back_cents), 0)
         FROM commissions WHERE affiliate_id = ? AND status = 'pending') as pending_cents,
        (SELECT COALESCE(SUM(commission_cents - clawed_back_cents), 0)
         FROM commissions WHERE affiliate_id = ? AND status = 'approved') as approved_cents,
        (SELECT COALESCE(SUM(commission_cents - clawed_back_cents), 0)
         FROM commissions WHERE affiliate_id = ? AND status = 'paid') as paid_cents,
        (SELECT COALESCE(SUM(gross_amount_cents - refunded_gross_cents), 0)
         FROM commissions WHERE affiliate_id = ? AND status NOT IN ('blocked')) as driven_revenue_cents`
    )
    .get(
      affiliate.id,
      affiliate.id,
      affiliate.id,
      affiliate.id,
      affiliate.id,
      affiliate.id,
      affiliate.id
    ) as {
    clicks: number;
    signups: number;
    conversions: number;
    pending_cents: number;
    approved_cents: number;
    paid_cents: number;
    driven_revenue_cents: number;
  };

  const commissions = db
    .prepare(
      `SELECT id, stripe_invoice_id, currency, gross_amount_cents, commission_cents,
              clawed_back_cents, refunded_gross_cents, status, created_at
       FROM commissions
       WHERE affiliate_id = ? AND status != 'blocked'
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(affiliate.id);

  const payouts = db
    .prepare(
      `SELECT id, amount_cents, currency, method, reference_note, status, paid_at
       FROM payouts
       WHERE affiliate_id = ?
       ORDER BY paid_at DESC
       LIMIT 30`
    )
    .all(affiliate.id);

  const conversionRate = stats.clicks > 0 ? stats.conversions / stats.clicks : 0;

  return NextResponse.json({
    affiliate,
    program,
    referralUrl: `${program.product_url.replace(/\/+$/, '')}/?via=${affiliate.code}`,
    metrics: {
      clicks: stats.clicks,
      signups: stats.signups,
      conversions: stats.conversions,
      conversionRate,
      pendingCents: stats.pending_cents,
      approvedCents: stats.approved_cents,
      paidCents: stats.paid_cents,
      totalEarnedCents: stats.pending_cents + stats.approved_cents + stats.paid_cents,
      drivenRevenueCents: stats.driven_revenue_cents,
    },
    commissions,
    payouts,
    enterprise: getEnterpriseCapabilities(),
  });
}
