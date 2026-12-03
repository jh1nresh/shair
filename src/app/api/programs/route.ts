import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { percentToBps } from '@/lib/commission';
import { generateId, getDb } from '@/lib/db';
import { sanitizeDisplayText, sanitizeHttpUrl, sanitizeProgramSlug } from '@/lib/sanitize';

export async function GET(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const db = getDb();
  const programs = db.prepare('SELECT * FROM programs ORDER BY created_at DESC').all();
  return NextResponse.json({ programs });
}

export async function POST(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const name = sanitizeDisplayText(body.name, 80);
  if (name.length < 2) {
    return NextResponse.json({ error: 'Program name must be at least 2 characters.' }, { status: 400 });
  }

  const rawSlug =
    typeof body.slug === 'string' && body.slug.trim()
      ? body.slug
      : name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const slug = sanitizeProgramSlug(rawSlug);
  if (!slug) {
    return NextResponse.json(
      { error: 'Program slug must be 2-48 lowercase alphanumeric/hyphen characters.' },
      { status: 400 }
    );
  }

  const productUrl = sanitizeHttpUrl(body.productUrl ?? body.product_url);
  if (!productUrl) {
    return NextResponse.json(
      { error: 'Valid http:// or https:// product URL is required.' },
      { status: 400 }
    );
  }

  const commissionType = body.commissionType === 'fixed' ? 'fixed' : 'percentage';
  let commissionBps = 3000;
  let fixedCommissionCents = 0;

  if (commissionType === 'percentage') {
    const pct = Number(body.commissionPercent ?? 30);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return NextResponse.json(
        { error: 'Commission percentage must be between 0 and 100.' },
        { status: 400 }
      );
    }
    commissionBps = percentToBps(pct);
  } else {
    const fixedDollars = Number(body.fixedCommissionDollars ?? 0);
    if (!Number.isFinite(fixedDollars) || fixedDollars < 0 || fixedDollars > 100_000) {
      return NextResponse.json(
        { error: 'Fixed commission must be between $0 and $100,000.' },
        { status: 400 }
      );
    }
    fixedCommissionCents = Math.round(fixedDollars * 100);
    commissionBps = 0;
  }

  const recurringMonths =
    body.recurringMonths === null || body.recurringMonths === '' || body.recurringMonths === undefined
      ? null
      : Number.parseInt(String(body.recurringMonths), 10);
  if (recurringMonths !== null && (!Number.isSafeInteger(recurringMonths) || recurringMonths < 1 || recurringMonths > 120)) {
    return NextResponse.json(
      { error: 'Recurring duration must be blank (lifetime) or 1-120 months.' },
      { status: 400 }
    );
  }

  const cookieWindowDays = Number.parseInt(String(body.cookieWindowDays ?? 60), 10);
  if (!Number.isSafeInteger(cookieWindowDays) || cookieWindowDays < 1 || cookieWindowDays > 365) {
    return NextResponse.json(
      { error: 'Cookie window must be between 1 and 365 days.' },
      { status: 400 }
    );
  }

  const minPayoutDollars = Number(body.minPayoutDollars ?? 50);
  if (!Number.isFinite(minPayoutDollars) || minPayoutDollars < 0 || minPayoutDollars > 50_000) {
    return NextResponse.json(
      { error: 'Minimum payout threshold must be between $0 and $50,000.' },
      { status: 400 }
    );
  }
  const minPayoutCents = Math.round(minPayoutDollars * 100);
  const autoApprove = body.autoApproveAffiliates === false ? 0 : 1;
  const blockSameDomain = body.blockSameDomain === false ? 0 : 1;

  const db = getDb();
  const exists = db.prepare('SELECT id FROM programs WHERE slug = ?').get(slug);
  if (exists) {
    return NextResponse.json({ error: `Program slug "${slug}" already exists.` }, { status: 409 });
  }

  const id = generateId('prog');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO programs (
      id, slug, name, product_url, commission_type, commission_bps, fixed_commission_cents,
      recurring_months, cookie_window_days, min_payout_cents, auto_approve_affiliates,
      block_same_domain, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
  ).run(
    id,
    slug,
    name,
    productUrl,
    commissionType,
    commissionBps,
    fixedCommissionCents,
    recurringMonths,
    cookieWindowDays,
    minPayoutCents,
    autoApprove,
    blockSameDomain,
    now
  );

  const created = db.prepare('SELECT * FROM programs WHERE id = ?').get(id);
  return NextResponse.json({ program: created }, { status: 201 });
}
