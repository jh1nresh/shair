import crypto from 'node:crypto';

const AFFILIATE_CODE_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const PROGRAM_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;
const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

/**
 * Strictly validates and normalizes an affiliate referral code (`?via=` / `?ref=`).
 * Rejects XSS payloads, SQL metacharacters, whitespace, quotes, angle brackets, and control chars.
 */
export function sanitizeAffiliateCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (!AFFILIATE_CODE_RE.test(normalized)) {
    return null;
  }
  return normalized;
}

export function sanitizeProgramSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (!PROGRAM_SLUG_RE.test(normalized)) {
    return null;
  }
  return normalized;
}

/**
 * Sanitizes a visitor ID or cookie token so header injection (\r\n, ;, =) is impossible.
 */
export function sanitizeCookieToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Allows only http:// or https:// URLs. Rejects javascript:, data:, vbscript:, etc.
 */
export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  // Block control chars
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized.length > 254 || !EMAIL_RE.test(normalized)) {
    return null;
  }
  return normalized;
}

/**
 * Canonicalizes an email for self-referral comparison (strips +aliases and gmail dots).
 */
export function canonicalizeEmail(email: string): string {
  const clean = sanitizeEmail(email);
  if (!clean) return '';
  const [localPart, domain] = clean.split('@');
  const withoutPlus = localPart.split('+')[0];
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return `${withoutPlus.replace(/\./g, '')}@gmail.com`;
  }
  return `${withoutPlus}@${domain}`;
}

export function extractEmailDomain(email: string): string | null {
  const clean = sanitizeEmail(email);
  if (!clean) return null;
  return clean.split('@')[1] ?? null;
}

export function sanitizeDisplayText(raw: unknown, maxLen = 100): string {
  if (typeof raw !== 'string') return '';
  // Remove angle brackets and control characters to neutralize HTML injection
  return raw
    .replace(/[\x00-\x1f\x7f<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Deterministic privacy-preserving IP hash (salted SHA-256 prefix) for rate/fraud checks.
 */
export function hashIpAddress(ip: string): string {
  const salt = process.env.SHAIR_IP_SALT || 'shair-local-ip-salt-v1';
  return crypto
    .createHash('sha256')
    .update(`${salt}:${ip.trim()}`)
    .digest('hex')
    .slice(0, 24);
}

/**
 * RFC 4180 CSV escaping + spreadsheet formula injection neutralization (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}
