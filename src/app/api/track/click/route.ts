import { NextRequest, NextResponse } from 'next/server';
import { generateId, getDb, stmt } from '@/lib/db';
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
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400, headers: CORS_HEADERS });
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
    return NextResponse.json({ error: 'Invalid program slug.' }, { status: 400, headers: CORS_HEADERS });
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
  const row = stmt(
    db,
    `SELECT a.id as aff_id, a.code as aff_code, a.status as aff_status,
            p.id as prog_id, p.slug as prog_slug, p.status as prog_status,
            p.cookie_window_days
     FROM affiliates a
     JOIN programs p ON p.id = a.program_id
     WHERE a.code = ?`
  ).get(code) as
    | {
        aff_id: string;
        aff_code: string;
        aff_status: string;
        prog_id: string;
        prog_slug: string;
        prog_status: string;
        cookie_window_days: number;
      }
    | undefined;

  if (!row || row.aff_status !== 'active') {
    return NextResponse.json(
      { ok: false, attributed: false, error: 'Affiliate code not found or inactive.' },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  if (row.prog_status !== 'active') {
    return NextResponse.json(
      { ok: false, attributed: false, error: 'Affiliate program is inactive.' },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  if (programSlug && row.prog_slug !== programSlug) {
    return NextResponse.json(
      { ok: false, attributed: false, error: 'Affiliate code does not belong to specified program.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const now = new Date().toISOString();
  const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString();
  const clickId = generateId('clk');

  const isSuspicious = db
    .transaction(() => {
      const recent = (
        stmt(db, 'SELECT COUNT(*) as c FROM clicks WHERE ip_hash = ? AND created_at >= ?').get(
          ipHash,
          tenMinAgo
        ) as { c: number }
      ).c;
      const suspicious = recent >= 15 ? 1 : 0;

      stmt(
        db,
        `INSERT INTO clicks (
          id, program_id, affiliate_id, affiliate_code, visitor_id, ip_hash,
          user_agent, referrer_url, landing_url, is_suspicious, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        clickId,
        row.prog_id,
        row.aff_id,
        row.aff_code,
        visitorId,
        ipHash,
        userAgent,
        referrerUrl,
        landingUrl,
        suspicious,
        now
      );

      if (suspicious === 1) {
        stmt(
          db,
          `INSERT INTO fraud_events (id, program_id, affiliate_id, event_type, severity, reason, metadata_json, created_at)
           VALUES (?, ?, ?, 'duplicate_ip_spike', 'medium', ?, ?, ?)`
        ).run(
          generateId('frd'),
          row.prog_id,
          row.aff_id,
          `High-velocity click spike from single IP hash (${recent + 1} clicks in 10m) on code "${row.aff_code}".`,
          JSON.stringify({ clickId, ipHash, recentClicks: recent + 1 }),
          now
        );
      }
      return suspicious;
    })
    .immediate();

  const res = NextResponse.json(
    {
      ok: true,
      attributed: true,
      clickId,
      code: row.aff_code,
      program: row.prog_slug,
      visitorId,
      cookieWindowDays: row.cookie_window_days,
      suspicious: isSuspicious === 1,
    },
    { status: 201, headers: CORS_HEADERS }
  );

  const cookieOpts = {
    maxAge: row.cookie_window_days * 86_400,
    path: '/',
    sameSite: 'lax' as const,
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
  };
  res.cookies.set('shair_ref', row.aff_code, cookieOpts);
  res.cookies.set('shair_vid', visitorId, cookieOpts);
  return res;
}
