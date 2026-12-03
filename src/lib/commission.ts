/**
 * Exact integer-cent commission & proportional refund clawback engine.
 * All arithmetic uses integer cents and BigInt intermediates — ZERO floating-point drift.
 */

export type CommissionType = 'percentage' | 'fixed';

export interface CommissionCalculationInput {
  grossAmountCents: number;
  commissionType: CommissionType;
  /** Basis points (0..10000). e.g. 3000 = 30.00%, 2550 = 25.50%. */
  commissionBps: number;
  /** Fixed commission amount in cents when commissionType === 'fixed'. */
  fixedCommissionCents?: number;
}

export interface RefundClawbackInput {
  originalGrossCents: number;
  originalCommissionCents: number;
  alreadyClawedBackCents: number;
  /**
   * Cumulative refunded gross amount on the charge/invoice (e.g., Stripe `charge.amount_refunded`).
   * Must be >= 0. Clamped to originalGrossCents.
   */
  cumulativeRefundedGrossCents: number;
}

export interface RefundClawbackResult {
  deltaClawbackCents: number;
  newTotalClawedBackCents: number;
  remainingCommissionCents: number;
  isFullyReversed: boolean;
}

function assertSafeNonNegativeInt(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer (got ${value})`);
  }
}

/**
 * Convert a percentage (e.g., 30 or 22.5) to integer basis points (0..10000).
 */
export function percentToBps(percent: number): number {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new RangeError(`Commission percentage must be between 0 and 100 (got ${percent})`);
  }
  return Math.round(percent * 100);
}

/**
 * Calculates exact integer-cent commission using BigInt half-up rounding.
 * Guarantees:
 * - Returns safe non-negative integer
 * - For percentage: 0 <= result <= grossAmountCents
 * - For fixed: 0 if grossAmountCents === 0, else fixedCommissionCents (non-negative safe integer)
 */
export function calculateCommissionCents(input: CommissionCalculationInput): number {
  assertSafeNonNegativeInt(input.grossAmountCents, 'grossAmountCents');

  if (input.grossAmountCents === 0) {
    return 0;
  }

  if (input.commissionType === 'fixed') {
    const fixed = input.fixedCommissionCents ?? 0;
    assertSafeNonNegativeInt(fixed, 'fixedCommissionCents');
    return fixed;
  }

  assertSafeNonNegativeInt(input.commissionBps, 'commissionBps');
  if (input.commissionBps > 10000) {
    throw new RangeError(`commissionBps cannot exceed 10000 (got ${input.commissionBps})`);
  }

  const gross = BigInt(input.grossAmountCents);
  const bps = BigInt(input.commissionBps);
  // Half-up exact integer rounding: (gross * bps + 5000) / 10000
  const commission = (gross * bps + 5000n) / 10000n;
  const result = Number(commission);

  if (!Number.isSafeInteger(result) || result < 0 || result > input.grossAmountCents) {
    throw new RangeError('Commission calculation overflowed bounds');
  }
  return result;
}

/**
 * Computes proportional refund clawback in exact integer cents.
 * Uses cumulative refunded amount so multiple partial refunds summing to 100% ALWAYS
 * claw back 100% of originalCommissionCents with zero 1-cent rounding drift and zero negative balances.
 */
export function calculateProportionalClawbackCents(
  input: RefundClawbackInput
): RefundClawbackResult {
  assertSafeNonNegativeInt(input.originalGrossCents, 'originalGrossCents');
  assertSafeNonNegativeInt(input.originalCommissionCents, 'originalCommissionCents');
  assertSafeNonNegativeInt(input.alreadyClawedBackCents, 'alreadyClawedBackCents');
  assertSafeNonNegativeInt(input.cumulativeRefundedGrossCents, 'cumulativeRefundedGrossCents');

  if (input.alreadyClawedBackCents > input.originalCommissionCents) {
    throw new RangeError('alreadyClawedBackCents cannot exceed originalCommissionCents');
  }

  if (input.originalCommissionCents === 0 || input.originalGrossCents === 0) {
    return {
      deltaClawbackCents: 0,
      newTotalClawedBackCents: input.alreadyClawedBackCents,
      remainingCommissionCents: Math.max(0, input.originalCommissionCents - input.alreadyClawedBackCents),
      isFullyReversed: input.originalCommissionCents === input.alreadyClawedBackCents,
    };
  }

  const effectiveRefund = Math.min(input.cumulativeRefundedGrossCents, input.originalGrossCents);

  let targetTotalClawback: number;
  if (effectiveRefund >= input.originalGrossCents) {
    // Full refund always reverses 100% of the commission cleanly
    targetTotalClawback = input.originalCommissionCents;
  } else {
    const origComm = BigInt(input.originalCommissionCents);
    const refund = BigInt(effectiveRefund);
    const origGross = BigInt(input.originalGrossCents);
    const halfGross = origGross / 2n;
    targetTotalClawback = Number((origComm * refund + halfGross) / origGross);
    if (targetTotalClawback > input.originalCommissionCents) {
      targetTotalClawback = input.originalCommissionCents;
    }
  }

  const maxAdditional = input.originalCommissionCents - input.alreadyClawedBackCents;
  const rawDelta = targetTotalClawback - input.alreadyClawedBackCents;
  const deltaClawbackCents = Math.max(0, Math.min(maxAdditional, rawDelta));
  const newTotalClawedBackCents = input.alreadyClawedBackCents + deltaClawbackCents;
  const remainingCommissionCents = input.originalCommissionCents - newTotalClawedBackCents;

  return {
    deltaClawbackCents,
    newTotalClawedBackCents,
    remainingCommissionCents,
    isFullyReversed: remainingCommissionCents === 0 && input.originalCommissionCents > 0,
  };
}
