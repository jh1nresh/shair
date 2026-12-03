import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { percentToBps } from '@/lib/commission';
import { getDb, type ProgramRow } from '@/lib/db';
import { sanitizeDisplayText, sanitizeHttpUrl } from '@/lib/sanitize';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM programs WHERE id = ?').get(id) as
    | ProgramRow
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: 'Program not found.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const name = body.name !== undefined ? sanitizeDisplayText(body.name, 80) : existing.name;
  const productUrl =
    body.productUrl !== undefined
      ? sanitizeHttpUrl(body.productUrl) || existing.product_url
      : existing.product_url;
  const commissionBps =
    body.commissionPercent !== undefined
      ? percentToBps(Number(body.commissionPercent))
      : existing.commission_bps;
  const fixedCommissionCents =
    body.fixedCommissionDollars !== undefined
      ? Math.max(0, Math.round(Number(body.fixedCommissionDollars) * 100))
      : existing.fixed_commission_cents;
  const cookieWindowDays =
    body.cookieWindowDays !== undefined
      ? Math.max(1, Math.min(365, Number.parseInt(String(body.cookieWindowDays), 10)))
      : existing.cookie_window_days;
  const minPayoutCents =
    body.minPayoutDollars !== undefined
      ? Math.max(0, Math.round(Number(body.minPayoutDollars) * 100))
      : existing.min_payout_cents;
  const recurringMonths =
    body.recurringMonths === undefined
      ? existing.recurring_months
      : body.recurringMonths === null || body.recurringMonths === ''
        ? null
        : Math.max(1, Number.parseInt(String(body.recurringMonths), 10));
  const status =
    body.status === 'active' || body.status === 'paused' ? body.status : existing.status;
  const blockSameDomain =
    typeof body.blockSameDomain === 'boolean'
      ? body.blockSameDomain
        ? 1
        : 0
      : existing.block_same_domain;
  const autoApprove =
    typeof body.autoApproveAffiliates === 'boolean'
      ? body.autoApproveAffiliates
        ? 1
        : 0
      : existing.auto_approve_affiliates;

  db.prepare(
    `UPDATE programs
     SET name = ?, product_url = ?, commission_bps = ?, fixed_commission_cents = ?,
         recurring_months = ?, cookie_window_days = ?, min_payout_cents = ?,
         auto_approve_affiliates = ?, block_same_domain = ?, status = ?
     WHERE id = ?`
  ).run(
    name,
    productUrl,
    commissionBps,
    fixedCommissionCents,
    recurringMonths,
    cookieWindowDays,
    minPayoutCents,
    autoApprove,
    blockSameDomain,
    status,
    id
  );

  const updated = db.prepare('SELECT * FROM programs WHERE id = ?').get(id);
  return NextResponse.json({ program: updated });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { id } = await context.params;
  const db = getDb();
  const res = db.prepare('DELETE FROM programs WHERE id = ?').run(id);
  if (res.changes === 0) {
    return NextResponse.json({ error: 'Program not found.' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id });
}
