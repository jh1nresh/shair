import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { getDb, type CommissionRow } from '@/lib/db';

const ALLOWED_TRANSITIONS = new Set(['approved', 'pending', 'blocked', 'reversed']);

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
  const existing = db.prepare('SELECT * FROM commissions WHERE id = ?').get(id) as
    | CommissionRow
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: 'Commission not found.' }, { status: 404 });
  }

  if (existing.status === 'paid') {
    return NextResponse.json(
      { error: 'Paid commissions cannot be mutated directly.' },
      { status: 400 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const status = typeof body.status === 'string' ? body.status : '';
  if (!ALLOWED_TRANSITIONS.has(status)) {
    return NextResponse.json(
      { error: 'Invalid commission status transition.' },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE commissions SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    now,
    id
  );

  const updated = db.prepare('SELECT * FROM commissions WHERE id = ?').get(id);
  return NextResponse.json({ commission: updated });
}
