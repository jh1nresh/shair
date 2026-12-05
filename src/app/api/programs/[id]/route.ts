import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { percentToBps } from '@/lib/commission';
import { getDb, stmt, type ProgramRow } from '@/lib/db';
import { sanitizeDisplayText, sanitizeHttpUrl } from '@/lib/sanitize';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { id } = await context.params;
  const db = getDb();
  const existing = stmt(db, 'SELECT * FROM programs WHERE id = ?').get(id) as ProgramRow | undefined;
  if (!existing) return NextResponse.json({ error: 'Program not found.' }, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const name = body.name !== undefined ? sanitizeDisplayText(body.name, 80) : existing.name;
  if (name.length < 2) {
    return NextResponse.json({ error: 'Program name must be at least 2 characters.' }, { status: 400 });
  }

  const productUrl =
    body.productUrl !== undefined ? sanitizeHttpUrl(body.productUrl) : existing.product_url;
  if (!productUrl) {
    return NextResponse.json({ error: 'Valid http:// or https:// product URL is required.' }, { status: 400 });
  }

  let commissionBps = existing.commission_bps;
  if (body.commissionPercent !== undefined) {
    const pct = Number(body.commissionPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return NextResponse.json({ error: 'Commission percentage must be between 0 and 100.' }, { status: 400 });
    }
    commissionBps = percentToBps(pct);
  }

  let fixedCommissionCents = existing.fixed_commission_cents;
  if (body.fixedCommissionDollars !== undefined) {
    const val = Number(body.fixedCommissionDollars);
    if (!Number.isFinite(val) || val < 0 || val > 100_000) {
      return NextResponse.json({ error: 'Fixed commission must be between $0 and $100,000.' }, { status: 400 });
    }
    fixedCommissionCents = Math.round(val * 100);
  }

  let cookieWindowDays = existing.cookie_window_days;
  if (body.cookieWindowDays !== undefined) {
    const days = Number.parseInt(String(body.cookieWindowDays), 10);
    if (!Number.isSafeInteger(days) || days < 1 || days > 365) {
      return NextResponse.json({ error: 'Cookie window must be between 1 and 365 days.' }, { status: 400 });
    }
    cookieWindowDays = days;
  }

  let minPayoutCents = existing.min_payout_cents;
  if (body.minPayoutDollars !== undefined) {
    const val = Number(body.minPayoutDollars);
    if (!Number.isFinite(val) || val < 0 || val > 50_000) {
      return NextResponse.json({ error: 'Minimum payout must be between $0 and $50,000.' }, { status: 400 });
    }
    minPayoutCents = Math.round(val * 100);
  }

  let recurringMonths = existing.recurring_months;
  if (body.recurringMonths !== undefined) {
    if (body.recurringMonths === null || body.recurringMonths === '') {
      recurringMonths = null;
    } else {
      const m = Number.parseInt(String(body.recurringMonths), 10);
      if (!Number.isSafeInteger(m) || m < 1 || m > 120) {
        return NextResponse.json({ error: 'Recurring duration must be blank or 1-120 months.' }, { status: 400 });
      }
      recurringMonths = m;
    }
  }

  const status = body.status === 'active' || body.status === 'paused' ? body.status : existing.status;
  const blockSameDomain =
    typeof body.blockSameDomain === 'boolean' ? (body.blockSameDomain ? 1 : 0) : existing.block_same_domain;
  const autoApprove =
    typeof body.autoApproveAffiliates === 'boolean'
      ? body.autoApproveAffiliates
        ? 1
        : 0
      : existing.auto_approve_affiliates;

  stmt(
    db,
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

  return NextResponse.json({ program: stmt(db, 'SELECT * FROM programs WHERE id = ?').get(id) });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  const res = stmt(getDb(), 'DELETE FROM programs WHERE id = ?').run(id);
  if (res.changes === 0) return NextResponse.json({ error: 'Program not found.' }, { status: 404 });
  return NextResponse.json({ deleted: true, id });
}
