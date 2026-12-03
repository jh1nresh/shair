import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  createPartnerSessionToken,
  getPartnerSession,
  isDemoModeEnabled,
  PARTNER_COOKIE_NAME,
} from '@/lib/auth';
import { getDb, type AffiliateRow } from '@/lib/db';
import { sanitizeAffiliateCode, sanitizeEmail } from '@/lib/sanitize';

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export async function GET(request: NextRequest) {
  const session = getPartnerSession(request);
  return NextResponse.json({
    authenticated: Boolean(session),
    partner: session
      ? {
          affiliateId: session.affiliateId,
          code: session.affiliateCode,
          email: session.email,
        }
      : null,
    demoMode: isDemoModeEnabled(),
  });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const code = sanitizeAffiliateCode(body.code);
  if (!code) {
    return NextResponse.json({ error: 'Valid affiliate code is required.' }, { status: 400 });
  }

  const db = getDb();
  const affiliate = db
    .prepare('SELECT * FROM affiliates WHERE code = ?')
    .get(code) as AffiliateRow | undefined;

  if (!affiliate) {
    return NextResponse.json({ error: 'Partner account not found.' }, { status: 404 });
  }

  const demoSignIn = body.demo === true && isDemoModeEnabled();
  const accessKey = typeof body.accessKey === 'string' ? body.accessKey.trim() : '';
  const email = sanitizeEmail(body.email);

  // Authenticate by portal_access_key, OR matching email+code, OR demo quick-login in demo mode
  const keyMatches = accessKey.length > 0 && safeEqual(accessKey, affiliate.portal_access_key);
  const emailMatches = email !== null && email === affiliate.email.toLowerCase();

  if (!demoSignIn && !keyMatches && !emailMatches) {
    return NextResponse.json(
      { error: 'Invalid partner email or portal access key.' },
      { status: 401 }
    );
  }

  const token = createPartnerSessionToken({
    id: affiliate.id,
    code: affiliate.code,
    email: affiliate.email,
  });

  const res = NextResponse.json(
    {
      authenticated: true,
      role: 'partner',
      code: affiliate.code,
      token,
    },
    { status: 200 }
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

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false }, { status: 200 });
  res.cookies.set(PARTNER_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}
