import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { buildPayoutsCsv, type PayoutCsvRow } from '@/lib/csv';
import { getDb } from '@/lib/db';

/**
 * 1-click CSV export for Wise / PayPal / Stripe Connect batch payouts.
 * Supports ?mode=due (export currently owed commissions ready for transfer) or ?mode=history (completed payouts).
 */
export async function GET(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const mode = request.nextUrl.searchParams.get('mode') === 'history' ? 'history' : 'due';
  const db = getDb();

  let rows: PayoutCsvRow[] = [];

  if (mode === 'due') {
    const due = db
      .prepare(
        `SELECT a.id as affiliate_id, a.code as affiliate_code, a.name as affiliate_name,
                a.email as affiliate_email, a.payout_method, a.payout_details,
                SUM(c.commission_cents - c.clawed_back_cents) as amount_cents,
                COUNT(c.id) as commission_count
         FROM commissions c
         JOIN affiliates a ON a.id = c.affiliate_id
         WHERE c.status IN ('pending', 'approved') AND c.payout_id IS NULL
           AND (c.commission_cents - c.clawed_back_cents) > 0
         GROUP BY a.id
         ORDER BY amount_cents DESC`
      )
      .all() as Array<{
      affiliate_id: string;
      affiliate_code: string;
      affiliate_name: string;
      affiliate_email: string;
      payout_method: string;
      payout_details: string;
      amount_cents: number;
      commission_count: number;
    }>;

    rows = due.map((d) => ({
      payoutId: `due_${d.affiliate_code}`,
      affiliateCode: d.affiliate_code,
      affiliateName: d.affiliate_name,
      affiliateEmail: d.affiliate_email,
      payoutMethod: d.payout_method,
      payoutDetails: d.payout_details || d.affiliate_email,
      amountCents: d.amount_cents,
      currency: 'usd',
      commissionCount: d.commission_count,
      status: 'due_for_payout',
      referenceNote: `Shair Affiliate Payout (${d.affiliate_code})`,
      paidAt: '',
    }));
  } else {
    const history = db
      .prepare(
        `SELECT pay.id as payout_id, a.code as affiliate_code, a.name as affiliate_name,
                a.email as affiliate_email, pay.method as payout_method, a.payout_details,
                pay.amount_cents, pay.currency, pay.status, pay.reference_note, pay.paid_at,
                (SELECT COUNT(*) FROM commissions c WHERE c.payout_id = pay.id) as commission_count
         FROM payouts pay
         JOIN affiliates a ON a.id = pay.affiliate_id
         ORDER BY pay.paid_at DESC`
      )
      .all() as Array<{
      payout_id: string;
      affiliate_code: string;
      affiliate_name: string;
      affiliate_email: string;
      payout_method: string;
      payout_details: string;
      amount_cents: number;
      currency: string;
      status: string;
      reference_note: string;
      paid_at: string;
      commission_count: number;
    }>;

    rows = history.map((h) => ({
      payoutId: h.payout_id,
      affiliateCode: h.affiliate_code,
      affiliateName: h.affiliate_name,
      affiliateEmail: h.affiliate_email,
      payoutMethod: h.payout_method,
      payoutDetails: h.payout_details || h.affiliate_email,
      amountCents: h.amount_cents,
      currency: h.currency,
      commissionCount: h.commission_count,
      status: h.status,
      referenceNote: h.reference_note,
      paidAt: h.paid_at,
    }));
  }

  const csv = buildPayoutsCsv(rows);
  const filename = `shair-payouts-${mode}-${new Date().toISOString().slice(0, 10)}.csv`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
