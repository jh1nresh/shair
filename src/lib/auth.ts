import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getDb, hashApiKey, stmt } from './db';

export const ADMIN_COOKIE_NAME = 'shair_admin_session';
export const PARTNER_COOKIE_NAME = 'shair_partner_session';

export interface AdminSessionPayload {
  role: 'admin';
  sub: string;
  exp: number;
}

export interface PartnerSessionPayload {
  role: 'partner';
  affiliateId: string;
  affiliateCode: string;
  email: string;
  exp: number;
}

export type SessionPayload = AdminSessionPayload | PartnerSessionPayload;

const getSessionSecret = () =>
  process.env.SHAIR_SESSION_SECRET || 'shair-dev-session-secret-replace-in-prod-32ch';

export const getAdminPassword = () => process.env.SHAIR_ADMIN_PASSWORD || 'shair-demo-admin';

export function isDemoModeEnabled(): boolean {
  if (process.env.SHAIR_DEMO_MODE === 'false') return false;
  if (process.env.NODE_ENV === 'production' && process.env.SHAIR_DEMO_MODE !== 'true') return false;
  return true;
}

export function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | null | undefined): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const encoded = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  if (!providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (!safeStringEqual(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    if (parsed.role === 'admin' && typeof parsed.sub === 'string') return parsed;
    if (
      parsed.role === 'partner' &&
      typeof parsed.affiliateId === 'string' &&
      typeof parsed.affiliateCode === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function createAdminSessionToken(ttlMs = 7 * 86_400_000): string {
  return signSessionToken({ role: 'admin', sub: 'founder', exp: Date.now() + ttlMs });
}

export function createPartnerSessionToken(
  affiliate: { id: string; code: string; email: string },
  ttlMs = 7 * 86_400_000
): string {
  return signSessionToken({
    role: 'partner',
    affiliateId: affiliate.id,
    affiliateCode: affiliate.code,
    email: affiliate.email,
    exp: Date.now() + ttlMs,
  });
}

function extractBearerToken(request: NextRequest | Request): string | null {
  const m = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

function getCookieFromRequest(request: NextRequest | Request, name: string): string | null {
  if ('cookies' in request && typeof request.cookies?.get === 'function') {
    return request.cookies.get(name)?.value ?? null;
  }
  const raw = request.headers.get('cookie');
  if (!raw) return null;
  for (const pair of raw.split(';')) {
    const idx = pair.indexOf('=');
    if (idx !== -1 && pair.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export type AdminAuthResult =
  | { ok: true; via: 'session' | 'api_key'; actor: string }
  | { ok: false; status: 401 | 403; error: string };

export function requireAdminAuth(request: NextRequest | Request): AdminAuthResult {
  const bearer = extractBearerToken(request);
  if (bearer) {
    const session = verifySessionToken(bearer);
    if (session) {
      return session.role === 'admin'
        ? { ok: true, via: 'session', actor: session.sub }
        : { ok: false, status: 403, error: 'Partner credentials cannot access founder admin endpoints.' };
    }

    const db = getDb();
    const keyRow = stmt(db, 'SELECT id, name, scope FROM api_keys WHERE key_hash = ?').get(
      hashApiKey(bearer)
    ) as { id: string; name: string; scope: string } | undefined;

    if (keyRow) {
      if (keyRow.scope === 'admin') {
        stmt(db, 'UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(
          new Date().toISOString(),
          keyRow.id
        );
        return { ok: true, via: 'api_key', actor: keyRow.name };
      }
      return { ok: false, status: 403, error: 'Public API key cannot access founder admin endpoints.' };
    }

    // Explicitly 403 if a partner portal_access_key is presented on an admin route
    const affKey = stmt(db, 'SELECT code FROM affiliates WHERE portal_access_key = ?').get(bearer) as
      | { code: string }
      | undefined;
    if (affKey) {
      return { ok: false, status: 403, error: 'Partner portal keys cannot access founder admin endpoints.' };
    }

    return { ok: false, status: 401, error: 'Invalid admin API key or token.' };
  }

  const adminPayload = verifySessionToken(getCookieFromRequest(request, ADMIN_COOKIE_NAME));
  if (adminPayload?.role === 'admin') {
    return { ok: true, via: 'session', actor: adminPayload.sub };
  }

  const partnerPayload = verifySessionToken(getCookieFromRequest(request, PARTNER_COOKIE_NAME));
  if (partnerPayload?.role === 'partner') {
    return {
      ok: false,
      status: 403,
      error: 'Partner session is not authorized for founder admin actions.',
    };
  }

  return { ok: false, status: 401, error: 'Founder authentication required.' };
}

export type PartnerAuthResult =
  | { ok: true; role: 'admin' | 'partner'; affiliateCode: string }
  | { ok: false; status: 401 | 403; error: string };

export function requirePartnerAuth(
  request: NextRequest | Request,
  targetCode: string
): PartnerAuthResult {
  const target = targetCode.trim().toLowerCase();

  const bearer = extractBearerToken(request);
  if (bearer) {
    const payload = verifySessionToken(bearer);
    if (payload?.role === 'admin') return { ok: true, role: 'admin', affiliateCode: target };
    if (payload?.role === 'partner') {
      return payload.affiliateCode === target
        ? { ok: true, role: 'partner', affiliateCode: target }
        : {
            ok: false,
            status: 403,
            error: `Forbidden: signed in as partner "${payload.affiliateCode}", cannot view "${target}".`,
          };
    }

    const db = getDb();
    const keyRow = stmt(db, 'SELECT id, scope FROM api_keys WHERE key_hash = ?').get(
      hashApiKey(bearer)
    ) as { id: string; scope: string } | undefined;
    if (keyRow?.scope === 'admin') return { ok: true, role: 'admin', affiliateCode: target };

    const affByKey = stmt(db, 'SELECT code FROM affiliates WHERE portal_access_key = ?').get(bearer) as
      | { code: string }
      | undefined;
    if (affByKey) {
      return affByKey.code === target
        ? { ok: true, role: 'partner', affiliateCode: target }
        : {
            ok: false,
            status: 403,
            error: `Forbidden: portal access key belongs to "${affByKey.code}", cannot view "${target}".`,
          };
    }
    return { ok: false, status: 401, error: 'Invalid credentials.' };
  }

  const partnerToken =
    request.headers.get('x-shair-partner-token') || getCookieFromRequest(request, PARTNER_COOKIE_NAME);
  const partnerPayload = verifySessionToken(partnerToken);
  if (partnerPayload?.role === 'partner') {
    return partnerPayload.affiliateCode === target
      ? { ok: true, role: 'partner', affiliateCode: target }
      : {
          ok: false,
          status: 403,
          error: `Forbidden: signed in as partner "${partnerPayload.affiliateCode}", cannot access "${target}".`,
        };
  }

  const adminPayload = verifySessionToken(getCookieFromRequest(request, ADMIN_COOKIE_NAME));
  if (adminPayload?.role === 'admin') {
    return { ok: true, role: 'admin', affiliateCode: target };
  }

  return { ok: false, status: 401, error: 'Partner authentication required.' };
}

export function getPartnerSession(request: NextRequest | Request): PartnerSessionPayload | null {
  const payload = verifySessionToken(getCookieFromRequest(request, PARTNER_COOKIE_NAME));
  return payload?.role === 'partner' ? payload : null;
}

export function isAdminAuthenticated(request: NextRequest | Request): boolean {
  return requireAdminAuth(request).ok;
}
