import { NextRequest, NextResponse } from 'next/server';
import { generateId, getDb, type AffiliateRow, type ProgramRow } from '@/lib/db';
import {
  hashIpAddress,
  sanitizeAffiliateCode,
  sanitizeCookieToken,
  sanitizeDisplayText,
  sanitizeHttpUrl,
  sanitizeProgramSlug,
} from '@/lib/sanitize';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const code = sanitizeAffiliateCode(body.code ?? body.via ?? body.ref);
  if (!code) {
    return NextResponse.json(
      { error: 'Invalid affiliate referral code. Allowed: lowercase alphanumeric, hyphen, underscore (2-32 chars).' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const programSlug = body.program ? sanitizeProgramSlug(body.program) : null;
  if (body.program && !programSlug) {
    return NextResponse.json(
      { error: 'Invalid program slug.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const visitorId = sanitizeCookieToken(body.visitorId) || generateId('vis');
  const landingUrl = sanitizeHttpUrl(body.landingUrl);
  const referrerUrl = sanitizeHttpUrl(body.referrerUrl);
  const userAgent = sanitizeDisplayText(request.headers.get('user-agent') || '', 240);

  const rawIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    '127.0.0.1';
  const ipHash = hashIpAddress(rawIp);

  const db = getDb();
  const affiliate = db
    .prepare('SELECT * FROM affiliates WHERE code = ?')
    .get(code) as AffiliateRow | undefined;

  if (!affiliate || affiliate.status !== 'active') {
    return NextResponse.json(
      { ok: false, attributed: false, error: 'Affiliate code not found or inactive.' },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  const program = db
    .prepare('SELECT * FROM programs WHERE id = ?')
    .get(affiliate.program_id) as ProgramRow | undefined;

  if (!program || program.status !== 'active') {
    return NextResponse.json(
      { ok: false, attributed: false, error: 'Affiliate program is inactive.' },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  if (programSlug && program.slug !== programSlug) {
    return NextResponse.json(
      { ok: false, attributed: false, error: 'Affiliate code does not belong to specified program.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const now = new Date().toISOString();
  const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString();
  const recentIpRow = db
    .prepare('SELECT COUNT(*) as c FROM clicks WHERE ip_hash = ? AND created_at >= ?')
    .get(ipHash, tenMinAgo) as { c: number };

  const isSuspicious = recentIpRow.c >= 15 ? 1 : 0;
  const clickId = generateId('clk');

  db.prepare(
    `INSERT INTO clicks (
      id, program_id, affiliate_id, affiliate_code, visitor_id, ip_hash,
      user_agent, referrer_url, landing_url, is_suspicious, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    clickId,
    program.id,
    affiliate.id,
    affiliate.code,
    visitorId,
    ipHash,
    userAgent,
    referrerUrl,
    landingUrl,
    isSuspicious,
    now
  );

  if (isSuspicious === 1) {
    db.prepare(
      `INSERT INTO fraud_events (id, program_id, affiliate_id, event_type, severity, reason, metadata_json, created_at)
       VALUES (?, ?, ?, 'duplicate_ip_spike', 'medium', ?, ?, ?)`
    ).run(
      generateId('frd'),
      program.id,
      affiliate.id,
      `High-velocity click spike from single IP hash (${recentIpRow.c + 1} clicks in 10m) on code "${affiliate.code}".`,
      JSON.stringify({ clickId, ipHash, recentClicks: recentIpRow.c + 1 }),
      now
    );
  }

  const res = NextResponse.json(
    {
      ok: true,
      attributed: true,
      clickId,
      code: affiliate.code,
      program: program.slug,
      visitorId,
      cookieWindowDays: program.cookie_window_days,
      suspicious: isSuspicious === 1,
    },
    { status: 201, headers: CORS_HEADERS }
  );

  const maxAge = program.cookie_window_days * 86_400;
  res.cookies.set('shair_ref', affiliate.code, {
    maxAge,
    path: '/',
    sameSite: 'lax',
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
  });
  res.cookies.set('shair_vid', visitorId, {
    maxAge,
    path: '/',
    sameSite: 'lax',
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
  });

  return res;
}
