import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { buildPayoutsCsv, type PayoutCsvRow } from '@/lib/csv';
import { getDb, stmt } from '@/lib/db';

export async function GET(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const mode = request.nextUrl.searchParams.get('mode') === 'history' ? 'history' : 'due';
  const db = getDb();

  let rows: PayoutCsvRow[];
  if (mode === 'due') {
    const due = stmt(
      db,
      `SELECT a.code, a.name, a.email, a.payout_method, a.payout_details,
              SUM(c.commission_cents - c.clawed_back_cents) as amount_cents,
              COUNT(c.id) as commission_count
       FROM commissions c
       JOIN affiliates a ON a.id = c.affiliate_id
       WHERE c.status IN ('pending', 'approved') AND c.payout_id IS NULL
         AND (c.commission_cents - c.clawed_back_cents) > 0
       GROUP BY a.id
       ORDER BY amount_cents DESC`
    ).all() as Array<{
      code: string;
      name: string;
      email: string;
      payout_method: string;
      payout_details: string;
      amount_cents: number;
      commission_count: number;
    }>;

    rows = due.map((d) => ({
      payoutId: `due_${d.code}`,
      affiliateCode: d.code,
      affiliateName: d.name,
      affiliateEmail: d.email,
      payoutMethod: d.payout_method,
      payoutDetails: d.payout_details || d.email,
      amountCents: d.amount_cents,
      currency: 'usd',
      commissionCount: d.commission_count,
      status: 'due_for_payout',
      referenceNote: `Shair Affiliate Payout (${d.code})`,
      paidAt: '',
    }));
  } else {
    const history = stmt(
      db,
      `SELECT pay.id, a.code, a.name, a.email, pay.method, a.payout_details,
              pay.amount_cents, pay.currency, pay.status, pay.reference_note, pay.paid_at,
              COALESCE(pr.commission_count, 0) as commission_count
       FROM payouts pay
       JOIN affiliates a ON a.id = pay.affiliate_id
       LEFT JOIN payout_rollup pr ON pr.payout_id = pay.id
       ORDER BY pay.paid_at DESC`
    ).all() as Array<{
      id: string;
      code: string;
      name: string;
      email: string;
      method: string;
      payout_details: string;
      amount_cents: number;
      currency: string;
      status: string;
      reference_note: string;
      paid_at: string;
      commission_count: number;
    }>;

    rows = history.map((h) => ({
      payoutId: h.id,
      affiliateCode: h.code,
      affiliateName: h.name,
      affiliateEmail: h.email,
      payoutMethod: h.method,
      payoutDetails: h.payout_details || h.email,
      amountCents: h.amount_cents,
      currency: h.currency,
      commissionCount: h.commission_count,
      status: h.status,
      referenceNote: h.reference_note,
      paidAt: h.paid_at,
    }));
  }

  const filename = `shair-payouts-${mode}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(buildPayoutsCsv(rows), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
