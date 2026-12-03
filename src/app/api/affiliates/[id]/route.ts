import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { getDb, type AffiliateRow } from '@/lib/db';

const ALLOWED_STATUSES = new Set(['active', 'pending', 'paused', 'blocked']);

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
  const existing = db.prepare('SELECT * FROM affiliates WHERE id = ?').get(id) as
    | AffiliateRow
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: 'Affiliate not found.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const nextStatus =
    typeof body.status === 'string' && ALLOWED_STATUSES.has(body.status)
      ? body.status
      : existing.status;

  db.prepare('UPDATE affiliates SET status = ? WHERE id = ?').run(nextStatus, id);

  const updated = db
    .prepare(
      'SELECT id, program_id, code, name, email, payout_method, payout_details, status, created_at FROM affiliates WHERE id = ?'
    )
    .get(id);

  return NextResponse.json({ affiliate: updated });
}
