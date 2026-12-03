import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getDb, hashApiKey } from './db';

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

function getSessionSecret(): string {
  return process.env.SHAIR_SESSION_SECRET || 'shair-dev-session-secret-replace-in-prod-32ch';
}

export function getAdminPassword(): string {
  return process.env.SHAIR_ADMIN_PASSWORD || 'shair-demo-admin';
}

export function isDemoModeEnabled(): boolean {
  if (process.env.SHAIR_DEMO_MODE === 'false') return false;
  if (process.env.NODE_ENV === 'production' && process.env.SHAIR_DEMO_MODE !== 'true') {
    return false;
  }
  return true;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | null | undefined): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as SessionPayload;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    if (parsed.role === 'admin' && typeof parsed.sub === 'string') {
      return parsed;
    }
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
  return signSessionToken({
    role: 'admin',
    sub: 'founder',
    exp: Date.now() + ttlMs,
  });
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
  const authHeader = request.headers.get('authorization');
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function getCookieFromRequest(request: NextRequest | Request, name: string): string | null {
  if ('cookies' in request && typeof request.cookies?.get === 'function') {
    return request.cookies.get(name)?.value ?? null;
  }
  const raw = request.headers.get('cookie');
  if (!raw) return null;
  for (const pair of raw.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const k = pair.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export type AdminAuthResult =
  | { ok: true; via: 'session' | 'api_key'; actor: string }
  | { ok: false; status: 401 | 403; error: string };

export function requireAdminAuth(request: NextRequest | Request): AdminAuthResult {
  // 1. Check Bearer token (either admin API key OR admin signed session token)
  const bearer = extractBearerToken(request);
  if (bearer) {
    // Reject partner tokens explicitly with 403
    const asSession = verifySessionToken(bearer);
    if (asSession) {
      if (asSession.role === 'admin') {
        return { ok: true, via: 'session', actor: asSession.sub };
      }
      return {
        ok: false,
        status: 403,
        error: 'Partner credentials cannot access founder admin endpoints.',
      };
    }

    // Check API keys table
    const db = getDb();
    const keyHash = hashApiKey(bearer);
    const keyRow = db
      .prepare('SELECT id, name, scope FROM api_keys WHERE key_hash = ?')
      .get(keyHash) as { id: string; name: string; scope: string } | undefined;

    if (keyRow && keyRow.scope === 'admin') {
      db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        keyRow.id
      );
      return { ok: true, via: 'api_key', actor: keyRow.name };
    }

    return { ok: false, status: 401, error: 'Invalid admin API key or token.' };
  }

  // 2. Check Admin session cookie
  const adminCookie = getCookieFromRequest(request, ADMIN_COOKIE_NAME);
  if (adminCookie) {
    const payload = verifySessionToken(adminCookie);
    if (payload && payload.role === 'admin') {
      return { ok: true, via: 'session', actor: payload.sub };
    }
  }

  // 3. If caller only presented a partner session cookie, return explicit 403 Forbidden
  const partnerCookie = getCookieFromRequest(request, PARTNER_COOKIE_NAME);
  if (partnerCookie) {
    const partnerPayload = verifySessionToken(partnerCookie);
    if (partnerPayload && partnerPayload.role === 'partner') {
      return {
        ok: false,
        status: 403,
        error: 'Partner session is not authorized for founder admin actions.',
      };
    }
  }

  return { ok: false, status: 401, error: 'Founder authentication required.' };
}

export type PartnerAuthResult =
  | { ok: true; role: 'admin' | 'partner'; affiliateCode: string }
  | { ok: false; status: 401 | 403; error: string };

/**
 * Enforces strict partner isolation:
 * - Admin session/API key may view any partner portal.
 * - Partner A may ONLY view Partner A's own portal (`targetCode`). Attempting to access Partner B returns 403.
 */
export function requirePartnerAuth(
  request: NextRequest | Request,
  targetCode: string
): PartnerAuthResult {
  const normalizedTarget = targetCode.trim().toLowerCase();

  // Check admin credentials first (but don't mistakenly treat a partner Bearer token as invalid before checking partner role)
  const bearer = extractBearerToken(request);
  if (bearer) {
    const tokenPayload = verifySessionToken(bearer);
    if (tokenPayload?.role === 'admin') {
      return { ok: true, role: 'admin', affiliateCode: normalizedTarget };
    }
    if (tokenPayload?.role === 'partner') {
      if (tokenPayload.affiliateCode === normalizedTarget) {
        return { ok: true, role: 'partner', affiliateCode: normalizedTarget };
      }
      return {
        ok: false,
        status: 403,
        error: `Forbidden: signed in as partner "${tokenPayload.affiliateCode}", cannot view "${normalizedTarget}".`,
      };
    }

    // Check if bearer is a valid admin API key
    const db = getDb();
    const keyRow = db
      .prepare('SELECT id, scope FROM api_keys WHERE key_hash = ?')
      .get(hashApiKey(bearer)) as { id: string; scope: string } | undefined;
    if (keyRow && keyRow.scope === 'admin') {
      return { ok: true, role: 'admin', affiliateCode: normalizedTarget };
    }

    // Check if bearer is a direct portal_access_key matching an affiliate
    const affByKey = db
      .prepare('SELECT code FROM affiliates WHERE portal_access_key = ?')
      .get(bearer) as { code: string } | undefined;
    if (affByKey) {
      if (affByKey.code === normalizedTarget) {
        return { ok: true, role: 'partner', affiliateCode: normalizedTarget };
      }
      return {
        ok: false,
        status: 403,
        error: `Forbidden: portal access key belongs to "${affByKey.code}", cannot view "${normalizedTarget}".`,
      };
    }

    return { ok: false, status: 401, error: 'Invalid credentials.' };
  }

  // Check partner header or cookie
  const headerToken = request.headers.get('x-shair-partner-token');
  const partnerCookie = headerToken || getCookieFromRequest(request, PARTNER_COOKIE_NAME);
  if (partnerCookie) {
    const payload = verifySessionToken(partnerCookie);
    if (payload && payload.role === 'partner') {
      if (payload.affiliateCode === normalizedTarget) {
        return { ok: true, role: 'partner', affiliateCode: normalizedTarget };
      }
      return {
        ok: false,
        status: 403,
        error: `Forbidden: signed in as partner "${payload.affiliateCode}", cannot access "${normalizedTarget}".`,
      };
    }
  }

  // Check admin cookie as fallback (founders can inspect any partner's portal)
  const adminCookie = getCookieFromRequest(request, ADMIN_COOKIE_NAME);
  if (adminCookie) {
    const payload = verifySessionToken(adminCookie);
    if (payload && payload.role === 'admin') {
      return { ok: true, role: 'admin', affiliateCode: normalizedTarget };
    }
  }

  return { ok: false, status: 401, error: 'Partner authentication required.' };
}

export function getPartnerSession(request: NextRequest | Request): PartnerSessionPayload | null {
  const cookie = getCookieFromRequest(request, PARTNER_COOKIE_NAME);
  const payload = verifySessionToken(cookie);
  return payload && payload.role === 'partner' ? payload : null;
}

export function isAdminAuthenticated(request: NextRequest | Request): boolean {
  return requireAdminAuth(request).ok;
}
