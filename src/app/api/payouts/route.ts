import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { generateId, getDb } from '@/lib/db';
import { sanitizeDisplayText } from '@/lib/sanitize';

export async function GET(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const db = getDb();
  const payouts = db
    .prepare(
      `SELECT pay.*, a.code as affiliate_code, a.name as affiliate_name, a.email as affiliate_email,
              a.payout_details,
              (SELECT COUNT(*) FROM commissions c WHERE c.payout_id = pay.id) as commission_count
       FROM payouts pay
       JOIN affiliates a ON a.id = pay.affiliate_id
       ORDER BY pay.paid_at DESC`
    )
    .all();

  return NextResponse.json({ payouts });
}

/**
 * Marks all eligible pending/approved commissions for an affiliate (or all affiliates meeting min_payout)
 * as paid inside a single atomic transaction.
 */
export async function POST(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const affiliateId = typeof body.affiliateId === 'string' && body.affiliateId.trim()
    ? body.affiliateId.trim()
    : null;
  const referenceNote =
    sanitizeDisplayText(body.referenceNote, 120) ||
    `BATCH-${new Date().toISOString().slice(0, 10)}`;
  const includePending = body.includePending !== false;
  const ignoreThreshold = body.ignoreThreshold === true;

  const db = getDb();
  const now = new Date().toISOString();
  const eligibleStatuses = includePending ? `('pending', 'approved')` : `('approved')`;

  const createdPayouts = db.transaction(() => {
    const query = affiliateId
      ? `SELECT a.id as affiliate_id, a.program_id, a.payout_method, p.min_payout_cents,
                SUM(c.commission_cents - c.clawed_back_cents) as payable_cents,
                COUNT(c.id) as comm_count
         FROM commissions c
         JOIN affiliates a ON a.id = c.affiliate_id
         JOIN programs p ON p.id = c.program_id
         WHERE c.affiliate_id = ? AND c.status IN ${eligibleStatuses} AND c.payout_id IS NULL
           AND (c.commission_cents - c.clawed_back_cents) > 0
         GROUP BY a.id`
      : `SELECT a.id as affiliate_id, a.program_id, a.payout_method, p.min_payout_cents,
                SUM(c.commission_cents - c.clawed_back_cents) as payable_cents,
                COUNT(c.id) as comm_count
         FROM commissions c
         JOIN affiliates a ON a.id = c.affiliate_id
         JOIN programs p ON p.id = c.program_id
         WHERE c.status IN ${eligibleStatuses} AND c.payout_id IS NULL
           AND (c.commission_cents - c.clawed_back_cents) > 0
         GROUP BY a.id`;

    const groups = (
      affiliateId ? db.prepare(query).all(affiliateId) : db.prepare(query).all()
    ) as Array<{
      affiliate_id: string;
      program_id: string;
      payout_method: string;
      min_payout_cents: number;
      payable_cents: number;
      comm_count: number;
    }>;

    const results: Array<{ payoutId: string; affiliateId: string; amountCents: number; count: number }> = [];

    for (const g of groups) {
      if (!ignoreThreshold && g.payable_cents < g.min_payout_cents) {
        continue;
      }

      const payoutId = generateId('pay');
      db.prepare(
        `INSERT INTO payouts (id, program_id, affiliate_id, amount_cents, currency, method, reference_note, status, created_at, paid_at)
         VALUES (?, ?, ?, ?, 'usd', ?, ?, 'paid', ?, ?)`
      ).run(
        payoutId,
        g.program_id,
        g.affiliate_id,
        g.payable_cents,
        g.payout_method,
        referenceNote,
        now,
        now
      );

      db.prepare(
        `UPDATE commissions
         SET status = 'paid', payout_id = ?, updated_at = ?
         WHERE affiliate_id = ? AND status IN ${eligibleStatuses} AND payout_id IS NULL
           AND (commission_cents - clawed_back_cents) > 0`
      ).run(payoutId, now, g.affiliate_id);

      results.push({
        payoutId,
        affiliateId: g.affiliate_id,
        amountCents: g.payable_cents,
        count: g.comm_count,
      });
    }

    return results;
  })();

  if (createdPayouts.length === 0) {
    return NextResponse.json(
      {
        error: 'No eligible unpaid commissions met the minimum payout threshold.',
        payouts: [],
      },
      { status: 400 }
    );
  }

  return NextResponse.json({ payouts: createdPayouts }, { status: 201 });
}
