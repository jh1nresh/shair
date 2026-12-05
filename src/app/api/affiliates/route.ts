import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createPartnerSessionToken, PARTNER_COOKIE_NAME, requireAdminAuth } from '@/lib/auth';
import { generateId, getDb, stmt, type ProgramRow } from '@/lib/db';
import {
  hashIpAddress,
  sanitizeAffiliateCode,
  sanitizeDisplayText,
  sanitizeEmail,
  sanitizeProgramSlug,
} from '@/lib/sanitize';

export async function GET(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const affiliates = stmt(
    getDb(),
    'SELECT id, program_id, code, name, email, payout_method, payout_details, status, created_at FROM affiliates ORDER BY created_at DESC'
  ).all();
  return NextResponse.json({ affiliates });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const name = sanitizeDisplayText(body.name, 80);
  if (name.length < 2) {
    return NextResponse.json({ error: 'Full name is required (min 2 chars).' }, { status: 400 });
  }

  const email = sanitizeEmail(body.email);
  if (!email) {
    return NextResponse.json({ error: 'Valid email address is required.' }, { status: 400 });
  }

  const rawCode =
    typeof body.code === 'string' && body.code.trim()
      ? body.code
      : name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20);
  const code = sanitizeAffiliateCode(rawCode);
  if (!code) {
    return NextResponse.json(
      { error: 'Referral code must be 2-32 lowercase alphanumeric, hyphen, or underscore characters.' },
      { status: 400 }
    );
  }

  const db = getDb();
  let program: ProgramRow | undefined;
  if (typeof body.programSlug === 'string') {
    const slug = sanitizeProgramSlug(body.programSlug);
    if (slug) program = stmt(db, 'SELECT * FROM programs WHERE slug = ?').get(slug) as ProgramRow | undefined;
  } else if (typeof body.programId === 'string') {
    program = stmt(db, 'SELECT * FROM programs WHERE id = ?').get(body.programId) as ProgramRow | undefined;
  }

  if (!program || program.status !== 'active') {
    return NextResponse.json({ error: 'Affiliate program not found or inactive.' }, { status: 404 });
  }

  const payoutMethod =
    body.payoutMethod === 'paypal' || body.payoutMethod === 'stripe_connect' ? body.payoutMethod : 'wise';
  const payoutDetails = sanitizeDisplayText(body.payoutDetails ?? email, 120);
  const rawIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    '127.0.0.1';

  const id = generateId('aff');
  const portalAccessKey = `shair_pk_${crypto.randomBytes(12).toString('hex')}`;
  const status = program.auto_approve_affiliates === 1 ? 'active' : 'pending';
  const now = new Date().toISOString();

  try {
    stmt(
      db,
      `INSERT INTO affiliates (
        id, program_id, code, name, email, payout_method, payout_details,
        portal_access_key, status, signup_ip_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, program.id, code, name, email, payoutMethod, payoutDetails, portalAccessKey, status, hashIpAddress(rawIp), now);
  } catch (err) {
    if (err instanceof Error && err.message.includes('UNIQUE')) {
      return NextResponse.json(
        { error: `Referral code "${code}" is already taken. Try another handle.` },
        { status: 409 }
      );
    }
    throw err;
  }

  const token = createPartnerSessionToken({ id, code, email });
  const res = NextResponse.json(
    {
      affiliate: {
        id,
        program_id: program.id,
        program_slug: program.slug,
        code,
        name,
        email,
        payout_method: payoutMethod,
        payout_details: payoutDetails,
        portal_access_key: portalAccessKey,
        status,
        referral_url: `${program.product_url.replace(/\/+$/, '')}/?via=${code}`,
      },
      token,
    },
    { status: 201 }
  );
  res.cookies.set(PARTNER_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 86_400,
    secure: process.env.NODE_ENV === 'production',
  });
  return res;
}
