import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { getDb, stmt, type CommissionRow } from '@/lib/db';

const ALLOWED_TRANSITIONS = new Set(['approved', 'pending', 'blocked', 'reversed']);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { id } = await context.params;
  const db = getDb();
  const existing = stmt(db, 'SELECT id, status, payout_id FROM commissions WHERE id = ?').get(id) as
    | Pick<CommissionRow, 'id' | 'status' | 'payout_id'>
    | undefined;
  if (!existing) return NextResponse.json({ error: 'Commission not found.' }, { status: 404 });
  if (existing.status === 'paid' || existing.payout_id !== null) {
    return NextResponse.json({ error: 'Paid commissions cannot be mutated directly.' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const status = typeof body.status === 'string' ? body.status : '';
  if (!ALLOWED_TRANSITIONS.has(status)) {
    return NextResponse.json({ error: 'Invalid commission status transition.' }, { status: 400 });
  }

  const upd = stmt(
    db,
    "UPDATE commissions SET status = ?, updated_at = ? WHERE id = ? AND status != 'paid' AND payout_id IS NULL"
  ).run(status, new Date().toISOString(), id);
  if (upd.changes === 0) {
    return NextResponse.json({ error: 'Paid commissions cannot be mutated directly.' }, { status: 409 });
  }

  return NextResponse.json({ commission: stmt(db, 'SELECT * FROM commissions WHERE id = ?').get(id) });
}
