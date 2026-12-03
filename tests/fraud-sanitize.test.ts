import { describe, expect, it } from 'vitest';
import { buildPayoutsCsv } from '@/lib/csv';
import { evaluateAttributionFraud } from '@/lib/fraud';
import {
  canonicalizeEmail,
  sanitizeAffiliateCode,
  sanitizeCookieToken,
  sanitizeHttpUrl,
  sanitizeProgramSlug,
} from '@/lib/sanitize';

describe('Anti-fraud detection engine', () => {
  const activeAffiliate = {
    id: 'aff_1',
    code: 'sarah',
    email: 'sarah@acme-corp.io',
    status: 'active',
    signup_ip_hash: 'iphash_abc123',
  };

  it('blocks exact self-referral emails including +alias and Gmail dot tricks', () => {
    const exact = evaluateAttributionFraud({
      affiliate: activeAffiliate,
      customerEmail: 'SARAH@acme-corp.io',
      blockSameDomain: true,
    });
    expect(exact.allowed).toBe(false);
    expect(exact.decision).toBe('blocked');
    expect(exact.flags.map((f) => f.code)).toContain('self_referral_email');

    const plusAlias = evaluateAttributionFraud({
      affiliate: { ...activeAffiliate, email: 'alex.creator@gmail.com' },
      customerEmail: 'alexcreator+testbuy@gmail.com',
      blockSameDomain: true,
    });
    expect(plusAlias.allowed).toBe(false);
    expect(plusAlias.decision).toBe('blocked');
    expect(plusAlias.flags.map((f) => f.code)).toContain('self_referral_email');
  });

  it('flags same corporate domain self-referrals but does not false-positive on public consumer domains', () => {
    const sameCorp = evaluateAttributionFraud({
      affiliate: activeAffiliate,
      customerEmail: 'billing@acme-corp.io',
      blockSameDomain: true,
    });
    expect(sameCorp.decision).toBe('flagged');
    expect(sameCorp.flags.map((f) => f.code)).toContain('self_referral_domain');

    const twoGmails = evaluateAttributionFraud({
      affiliate: { ...activeAffiliate, email: 'creator@gmail.com' },
      customerEmail: 'totallydifferent@gmail.com',
      blockSameDomain: true,
    });
    expect(twoGmails.decision).toBe('clean');
    expect(twoGmails.flags).toHaveLength(0);
  });

  it('blocks inactive/paused/invalid affiliates and flags IP spikes', () => {
    const missing = evaluateAttributionFraud({
      affiliate: null,
      customerEmail: 'buyer@other.io',
      blockSameDomain: true,
    });
    expect(missing.allowed).toBe(false);
    expect(missing.flags[0]?.code).toBe('invalid_affiliate_code');

    const paused = evaluateAttributionFraud({
      affiliate: { ...activeAffiliate, status: 'paused' },
      customerEmail: 'buyer@other.io',
      blockSameDomain: true,
    });
    expect(paused.allowed).toBe(false);
    expect(paused.flags[0]?.code).toBe('inactive_affiliate');

    const ipSpike = evaluateAttributionFraud({
      affiliate: activeAffiliate,
      customerEmail: 'buyer@other.io',
      customerIpHash: 'iphash_abc123',
      recentClicksFromSameIp: 25,
      blockSameDomain: true,
    });
    expect(ipSpike.allowed).toBe(false); // 55 + 45 = 100 >= 90 -> blocked
    expect(ipSpike.flags.map((f) => f.code)).toContain('same_ip_as_affiliate');
    expect(ipSpike.flags.map((f) => f.code)).toContain('duplicate_ip_spike');
  });
});

describe('Cookie, referral code, URL & CSV sanitization (XSS/injection rejection)', () => {
  it('rejects XSS, SQLi, header injection, and oversized affiliate codes', () => {
    expect(sanitizeAffiliateCode('sarah_dev-1')).toBe('sarah_dev-1');
    expect(sanitizeAffiliateCode('  MARCUS  ')).toBe('marcus');

    const malicious = [
      '<script>alert(1)</script>',
      '"><img src=x onerror=alert(1)>',
      "sarah' OR '1'='1",
      'sarah; Path=/; HttpOnly',
      'sarah\r\nSet-Cookie: admin=1',
      'javascript:alert(1)',
      '../etc/passwd',
      'a', // too short (< 2)
      'a'.repeat(33), // too long (> 32)
      '-starts-with-dash',
      '',
    ];

    for (const payload of malicious) {
      expect(sanitizeAffiliateCode(payload)).toBeNull();
    }
  });

  it('sanitizes program slugs, cookie tokens, URLs, emails, and CSV formulas', () => {
    expect(sanitizeProgramSlug('pulseflow-pro')).toBe('pulseflow-pro');
    expect(sanitizeProgramSlug('bad_slug!')).toBeNull();

    expect(sanitizeCookieToken('vis_abc12345')).toBe('vis_abc12345');
    expect(sanitizeCookieToken('vis;Evil=1')).toBeNull();

    expect(sanitizeHttpUrl('https://pulseflow.app/?via=sarah')).toBe(
      'https://pulseflow.app/?via=sarah'
    );
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();

    expect(canonicalizeEmail('S.a.r.a.h+promo@Gmail.com')).toBe('sarah@gmail.com');

    // CSV formula injection defense
    const csv = buildPayoutsCsv([
      {
        payoutId: 'pay_1',
        affiliateCode: 'evil',
        affiliateName: '=CMD("calc")',
        affiliateEmail: '+sum@example.com',
        payoutMethod: 'wise',
        payoutDetails: '@IMPORTXML("http://evil")',
        amountCents: 5000,
        currency: 'usd',
        commissionCount: 1,
        status: 'paid',
        referenceNote: '-1+1',
        paidAt: '2026-12-03T00:00:00Z',
      },
    ]);
    expect(csv).toContain(`"'=CMD(""calc"")"`);
    expect(csv).toContain(`"'+sum@example.com"`);
    expect(csv).toContain(`"'@IMPORTXML(""http://evil"")"`);
    expect(csv).toContain(`"'-1+1"`);
  });
});
