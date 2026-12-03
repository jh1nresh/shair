import crypto from 'node:crypto';

export interface StripeSignatureVerificationResult {
  valid: boolean;
  timestamp?: number;
  reason?: string;
}

export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300; // 5 minutes (Stripe default)

/**
 * Generates an authentic Stripe-format `stripe-signature` header (`t=<ts>,v1=<hmac_hex>`).
 */
export function signStripePayload(
  rawBody: string,
  webhookSecret: string,
  timestampSeconds: number = Math.floor(Date.now() / 1000)
): string {
  const signedPayload = `${timestampSeconds}.${rawBody}`;
  const signature = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload, 'utf8')
    .digest('hex');
  return `t=${timestampSeconds},v1=${signature}`;
}

/**
 * Verifies a Stripe `stripe-signature` header using HMAC-SHA256 + constant-time comparison
 * and enforces replay timestamp tolerance.
 */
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

  if (!webhookSecret) {
    return { valid: false, reason: 'Webhook secret is not configured' };
  }

  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing stripe-signature header' };
  }

  const parts = signatureHeader.split(',').map((p) => p.trim()).filter(Boolean);
  let timestamp: number | null = null;
  const v1Signatures: string[] = [];

  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key === 't') {
      if (!/^\d+$/.test(val)) {
        return { valid: false, reason: 'Malformed timestamp in stripe-signature' };
      }
      timestamp = Number.parseInt(val, 10);
    } else if (key === 'v1') {
      if (/^[a-fA-F0-9]{64}$/.test(val)) {
        v1Signatures.push(val.toLowerCase());
      }
    }
  }

  if (timestamp === null || !Number.isSafeInteger(timestamp)) {
    return { valid: false, reason: 'Missing timestamp in stripe-signature' };
  }

  if (v1Signatures.length === 0) {
    return { valid: false, reason: 'No valid v1 signature found in stripe-signature' };
  }

  // Enforce replay protection window (both past and future clock skew)
  const ageSeconds = Math.abs(nowSeconds - timestamp);
  if (ageSeconds > toleranceSeconds) {
    return {
      valid: false,
      timestamp,
      reason: `Webhook timestamp outside tolerance window (${ageSeconds}s > ${toleranceSeconds}s)`,
    };
  }

  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const candidate of v1Signatures) {
    const candidateBuf = Buffer.from(candidate, 'hex');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true, timestamp };
    }
  }

  return { valid: false, timestamp, reason: 'HMAC-SHA256 signature mismatch' };
}

export function getStripeWebhookSecret(): string {
  return process.env.STRIPE_WEBHOOK_SECRET || 'whsec_shair_local_dev_secret_change_me';
}
