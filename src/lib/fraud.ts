import { canonicalizeEmail, extractEmailDomain } from './sanitize';

const PUBLIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'hey.com',
  'fastmail.com',
  'aol.com',
  'zoho.com',
  'yandex.com',
  'gmx.com',
  'mail.com',
  'duck.com',
  'tuta.io',
  'tutanota.com',
]);

export type FraudFlagCode =
  | 'invalid_affiliate_code'
  | 'inactive_affiliate'
  | 'self_referral_email'
  | 'self_referral_domain'
  | 'duplicate_ip_spike'
  | 'same_ip_as_affiliate';

export interface FraudFlag {
  code: FraudFlagCode;
  severity: 'medium' | 'high' | 'critical';
  message: string;
}

export interface FraudCheckInput {
  affiliate: {
    id: string;
    code: string;
    email: string;
    status: string;
    signup_ip_hash?: string | null;
  } | null;
  customerEmail: string | null;
  customerIpHash?: string | null;
  blockSameDomain: boolean;
  recentClicksFromSameIp?: number;
  ipSpikeThreshold?: number;
}

export interface FraudEvaluation {
  allowed: boolean;
  decision: 'clean' | 'flagged' | 'blocked';
  riskScore: number;
  flags: FraudFlag[];
}

export function evaluateAttributionFraud(input: FraudCheckInput): FraudEvaluation {
  const flags: FraudFlag[] = [];
  let riskScore = 0;

  if (!input.affiliate) {
    flags.push({
      code: 'invalid_affiliate_code',
      severity: 'critical',
      message: 'Referral code does not match any registered affiliate.',
    });
    return { allowed: false, decision: 'blocked', riskScore: 100, flags };
  }

  if (input.affiliate.status !== 'active') {
    flags.push({
      code: 'inactive_affiliate',
      severity: 'critical',
      message: `Affiliate "${input.affiliate.code}" is currently "${input.affiliate.status}" and ineligible for commission.`,
    });
    return { allowed: false, decision: 'blocked', riskScore: 100, flags };
  }

  if (input.customerEmail) {
    const custCanon = canonicalizeEmail(input.customerEmail);
    const affCanon = canonicalizeEmail(input.affiliate.email);
    if (custCanon && affCanon && custCanon === affCanon) {
      flags.push({
        code: 'self_referral_email',
        severity: 'critical',
        message: `Self-referral blocked: customer email matches affiliate email (${input.affiliate.email}).`,
      });
      riskScore += 95;
    } else if (input.blockSameDomain) {
      const custDomain = extractEmailDomain(input.customerEmail);
      const affDomain = extractEmailDomain(input.affiliate.email);
      if (custDomain && affDomain && custDomain === affDomain && !PUBLIC_EMAIL_DOMAINS.has(custDomain)) {
        flags.push({
          code: 'self_referral_domain',
          severity: 'high',
          message: `Same-company domain detected (@${custDomain}) between customer and affiliate "${input.affiliate.code}".`,
        });
        riskScore += 75;
      }
    }
  }

  if (
    input.customerIpHash &&
    input.affiliate.signup_ip_hash &&
    input.customerIpHash === input.affiliate.signup_ip_hash
  ) {
    flags.push({
      code: 'same_ip_as_affiliate',
      severity: 'high',
      message: 'Checkout/click IP matches affiliate signup IP address.',
    });
    riskScore += 55;
  }

  const threshold = input.ipSpikeThreshold ?? 15;
  if ((input.recentClicksFromSameIp ?? 0) >= threshold) {
    flags.push({
      code: 'duplicate_ip_spike',
      severity: 'medium',
      message: `High-velocity duplicate IP spike detected (${input.recentClicksFromSameIp} clicks within window).`,
    });
    riskScore += 45;
  }

  const clampedScore = Math.min(100, riskScore);
  if (flags.some((f) => f.severity === 'critical') || clampedScore >= 90) {
    return { allowed: false, decision: 'blocked', riskScore: clampedScore, flags };
  }
  if (flags.length > 0) {
    return { allowed: true, decision: 'flagged', riskScore: clampedScore, flags };
  }
  return { allowed: true, decision: 'clean', riskScore: 0, flags: [] };
}
