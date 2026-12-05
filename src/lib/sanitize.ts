import crypto from 'node:crypto';

const AFFILIATE_CODE_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const PROGRAM_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;
const COOKIE_TOKEN_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function sanitizeAffiliateCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const n = raw.trim().toLowerCase();
  return AFFILIATE_CODE_RE.test(n) ? n : null;
}

export function sanitizeProgramSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const n = raw.trim().toLowerCase();
  return PROGRAM_SLUG_RE.test(n) ? n : null;
}

export function sanitizeCookieToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.trim();
  return COOKIE_TOKEN_RE.test(t) ? t : null;
}

export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.trim();
  if (!t || t.length > 2048 || /[\x00-\x1f\x7f]/.test(t)) return null;
  try {
    const parsed = new URL(t);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function sanitizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const n = raw.trim().toLowerCase();
  return n.length <= 254 && EMAIL_RE.test(n) ? n : null;
}

/**
 * Canonicalizes an email for self-referral comparison (strips +aliases and Gmail dots).
 * Preserves localPart when '+' appears at index 0 to prevent unrelated '+a'/' +b' collisions.
 */
export function canonicalizeEmail(email: string): string {
  const clean = sanitizeEmail(email);
  if (!clean) return '';
  const [localPart, domain] = clean.split('@');
  const plusIdx = localPart.indexOf('+');
  const base = plusIdx > 0 ? localPart.slice(0, plusIdx) : localPart;
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    const nodots = base.replace(/\./g, '');
    return `${nodots || base}@gmail.com`;
  }
  return `${base}@${domain}`;
}

export function extractEmailDomain(email: string): string | null {
  const clean = sanitizeEmail(email);
  return clean ? (clean.split('@')[1] ?? null) : null;
}

export function sanitizeDisplayText(raw: unknown, maxLen = 100): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x1f\x7f<>]/g, '').trim().slice(0, maxLen);
}

export function hashIpAddress(ip: string): string {
  const salt = process.env.SHAIR_IP_SALT || 'shair-local-ip-salt-v1';
  return crypto.createHash('sha256').update(`${salt}:${ip.trim()}`).digest('hex').slice(0, 24);
}

/**
 * RFC 4180 CSV escaping + spreadsheet formula injection neutralization
 * (=, +, -, @, tab, CR, LF, and leading-whitespace formula smuggling).
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[\t\r\n]|^\s*[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}
