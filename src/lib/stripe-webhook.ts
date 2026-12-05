import crypto from 'node:crypto';

export interface StripeSignatureVerificationResult {
  valid: boolean;
  timestamp?: number;
  reason?: string;
}

export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;

export function signStripePayload(
  rawBody: string,
  webhookSecret: string,
  timestampSeconds: number = Math.floor(Date.now() / 1000)
): string {
  const sig = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestampSeconds}.${rawBody}`, 'utf8')
    .digest('hex');
  return `t=${timestampSeconds},v1=${sig}`;
}

export function verifyStripeSignature(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  webhookSecret: string;
  toleranceSeconds?: number;
  nowSeconds?: number;
}): StripeSignatureVerificationResult {
  const {
    rawBody,
    signatureHeader,
    webhookSecret,
    toleranceSeconds = DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
    nowSeconds = Math.floor(Date.now() / 1000),
  } = params;

  if (!webhookSecret) return { valid: false, reason: 'Webhook secret is not configured' };
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing stripe-signature header' };
  }

  let timestamp: number | null = null;
  const v1Sigs: string[] = [];

  for (const part of signatureHeader.split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key === 't') {
      if (!/^\d+$/.test(val)) return { valid: false, reason: 'Malformed timestamp in stripe-signature' };
      timestamp = Number.parseInt(val, 10);
    } else if (key === 'v1' && /^[a-fA-F0-9]{64}$/.test(val)) {
      v1Sigs.push(val.toLowerCase());
    }
  }

  if (timestamp === null || !Number.isSafeInteger(timestamp)) {
    return { valid: false, reason: 'Missing timestamp in stripe-signature' };
  }
  if (v1Sigs.length === 0) {
    return { valid: false, reason: 'No valid v1 signature found in stripe-signature' };
  }

  const age = Math.abs(nowSeconds - timestamp);
  if (age > toleranceSeconds) {
    return { valid: false, timestamp, reason: `Webhook timestamp outside tolerance window (${age}s > ${toleranceSeconds}s)` };
  }

  const expectedBuf = Buffer.from(
    crypto.createHmac('sha256', webhookSecret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex'),
    'hex'
  );

  for (const candidate of v1Sigs) {
    const buf = Buffer.from(candidate, 'hex');
    if (buf.length === expectedBuf.length && crypto.timingSafeEqual(buf, expectedBuf)) {
      return { valid: true, timestamp };
    }
  }
  return { valid: false, timestamp, reason: 'HMAC-SHA256 signature mismatch' };
}

export function getStripeWebhookSecret(): string {
  return process.env.STRIPE_WEBHOOK_SECRET || 'whsec_shair_local_dev_secret_change_me';
}
