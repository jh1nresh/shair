import { NextRequest, NextResponse } from 'next/server';
import { getDb, type ProgramRow } from '@/lib/db';
import { sanitizeProgramSlug } from '@/lib/sanitize';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug: rawSlug } = await context.params;
  const slug = sanitizeProgramSlug(rawSlug);
  if (!slug) {
    return NextResponse.json({ error: 'Invalid program slug.' }, { status: 400 });
  }

  const db = getDb();
  const program = db
    .prepare(
      `SELECT id, slug, name, product_url, commission_type, commission_bps,
              fixed_commission_cents, recurring_months, cookie_window_days,
              min_payout_cents, auto_approve_affiliates, status
       FROM programs WHERE slug = ?`
    )
    .get(slug) as Partial<ProgramRow> | undefined;

  if (!program || program.status !== 'active') {
    return NextResponse.json({ error: 'Affiliate program not found or paused.' }, { status: 404 });
  }

  return NextResponse.json({ program });
}
