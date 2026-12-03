import { describe, expect, it } from 'vitest';
import {
  calculateCommissionCents,
  calculateProportionalClawbackCents,
  percentToBps,
} from '@/lib/commission';

// Deterministic PRNG (Mulberry32) for reproducible property-based tests
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Integer-cent commission & proportional refund clawback math', () => {
  it('computes exact percentage commissions with half-up integer rounding', () => {
    expect(
      calculateCommissionCents({
        grossAmountCents: 19900,
        commissionType: 'percentage',
        commissionBps: 3000,
      })
    ).toBe(5970);

    // $19.99 * 30% = 599.7 cents -> half-up rounds to 600 cents ($6.00)
    expect(
      calculateCommissionCents({
        grossAmountCents: 1999,
        commissionType: 'percentage',
        commissionBps: 3000,
      })
    ).toBe(600);

    // Exact midpoint: 1 cent * 50% = 0.5 -> rounds half-up to 1 cent
    expect(
      calculateCommissionCents({
        grossAmountCents: 1,
        commissionType: 'percentage',
        commissionBps: 5000,
      })
    ).toBe(1);

    // Zero gross always yields zero commission
    expect(
      calculateCommissionCents({
        grossAmountCents: 0,
        commissionType: 'percentage',
        commissionBps: 3000,
      })
    ).toBe(0);

    // Large enterprise invoice ($10,000,000.00 = 1_000_000_000 cents) at 22.5% -> zero overflow
    expect(
      calculateCommissionCents({
        grossAmountCents: 1_000_000_000,
        commissionType: 'percentage',
        commissionBps: percentToBps(22.5),
      })
    ).toBe(225_000_000);
  });

  it('computes fixed bounties cleanly and rejects invalid inputs', () => {
    expect(
      calculateCommissionCents({
        grossAmountCents: 49900,
        commissionType: 'fixed',
        commissionBps: 0,
        fixedCommissionCents: 7500,
      })
    ).toBe(7500);

    expect(
      calculateCommissionCents({
        grossAmountCents: 0,
        commissionType: 'fixed',
        commissionBps: 0,
        fixedCommissionCents: 7500,
      })
    ).toBe(0);

    expect(() =>
      calculateCommissionCents({
        grossAmountCents: -100,
        commissionType: 'percentage',
        commissionBps: 3000,
      })
    ).toThrow(RangeError);

    expect(() =>
      calculateCommissionCents({
        grossAmountCents: 1000,
        commissionType: 'percentage',
        commissionBps: 10001,
      })
    ).toThrow(RangeError);

    expect(() =>
      calculateCommissionCents({
        grossAmountCents: 19.99, // float rejected!
        commissionType: 'percentage',
        commissionBps: 3000,
      })
    ).toThrow(RangeError);
  });

  it('property test: 1,000 randomized amounts, rates, and multi-step partial refund sequences have zero drift or negative balances', () => {
    const rand = mulberry32(20261203);

    for (let trial = 0; trial < 1000; trial++) {
      // Amounts from 1 cent up to $5,000,000.00 (500,000,000 cents)
      const grossCents = Math.floor(rand() * 500_000_000) + 1;
      const bps = Math.floor(rand() * 10001); // 0..10000 bps

      const commCents = calculateCommissionCents({
        grossAmountCents: grossCents,
        commissionType: 'percentage',
        commissionBps: bps,
      });

      expect(Number.isSafeInteger(commCents)).toBe(true);
      expect(commCents).toBeGreaterThanOrEqual(0);
      expect(commCents).toBeLessThanOrEqual(grossCents);

      // Partition grossCents into 2..6 sequential partial refunds summing to full grossCents
      const steps = Math.floor(rand() * 5) + 2;
      let cumulativeRefund = 0;
      let alreadyClawedBack = 0;
      let sumOfDeltas = 0;

      for (let s = 0; s < steps; s++) {
        if (s === steps - 1) {
          cumulativeRefund = grossCents;
        } else {
          const remaining = grossCents - cumulativeRefund;
          if (remaining > 0) {
            const add = Math.floor(rand() * remaining);
            cumulativeRefund += add;
          }
        }

        const res = calculateProportionalClawbackCents({
          originalGrossCents: grossCents,
          originalCommissionCents: commCents,
          alreadyClawedBackCents: alreadyClawedBack,
          cumulativeRefundedGrossCents: cumulativeRefund,
        });

        expect(Number.isSafeInteger(res.deltaClawbackCents)).toBe(true);
        expect(res.deltaClawbackCents).toBeGreaterThanOrEqual(0);
        expect(res.newTotalClawedBackCents).toBeLessThanOrEqual(commCents);
        expect(res.remainingCommissionCents).toBeGreaterThanOrEqual(0);
        expect(res.newTotalClawedBackCents + res.remainingCommissionCents).toBe(commCents);

        sumOfDeltas += res.deltaClawbackCents;
        alreadyClawedBack = res.newTotalClawedBackCents;

        // Re-applying same cumulative refund MUST be an idempotent 0-cent delta
        const replay = calculateProportionalClawbackCents({
          originalGrossCents: grossCents,
          originalCommissionCents: commCents,
          alreadyClawedBackCents: alreadyClawedBack,
          cumulativeRefundedGrossCents: cumulativeRefund,
        });
        expect(replay.deltaClawbackCents).toBe(0);
      }

      // After 100% cumulative refund, ZERO leftover commission and exact sum
      expect(alreadyClawedBack).toBe(commCents);
      expect(sumOfDeltas).toBe(commCents);
    }
  });
});
