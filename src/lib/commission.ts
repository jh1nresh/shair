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
  /** Cumulative refunded gross amount on the charge/invoice. Clamped to originalGrossCents. */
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

export function percentToBps(percent: number): number {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new RangeError(`Commission percentage must be between 0 and 100 (got ${percent})`);
  }
  return Math.round(percent * 100);
}

export function calculateCommissionCents(input: CommissionCalculationInput): number {
  assertSafeNonNegativeInt(input.grossAmountCents, 'grossAmountCents');
  if (input.commissionType !== 'percentage' && input.commissionType !== 'fixed') {
    throw new RangeError(`Unsupported commissionType: ${String(input.commissionType)}`);
  }
  if (input.grossAmountCents === 0) return 0;

  if (input.commissionType === 'fixed') {
    const fixed = input.fixedCommissionCents ?? 0;
    assertSafeNonNegativeInt(fixed, 'fixedCommissionCents');
    return fixed;
  }

  assertSafeNonNegativeInt(input.commissionBps, 'commissionBps');
  if (input.commissionBps > 10000) {
    throw new RangeError(`commissionBps cannot exceed 10000 (got ${input.commissionBps})`);
  }

  const commission = (BigInt(input.grossAmountCents) * BigInt(input.commissionBps) + 5000n) / 10000n;
  const result = Number(commission);
  if (!Number.isSafeInteger(result) || result < 0 || result > input.grossAmountCents) {
    throw new RangeError('Commission calculation overflowed bounds');
  }
  return result;
}

export function calculateProportionalClawbackCents(input: RefundClawbackInput): RefundClawbackResult {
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
    targetTotalClawback = input.originalCommissionCents;
  } else {
    const origGross = BigInt(input.originalGrossCents);
    const computed = Number(
      (BigInt(input.originalCommissionCents) * BigInt(effectiveRefund) + origGross / 2n) / origGross
    );
    targetTotalClawback = Math.min(input.originalCommissionCents, computed);
  }

  const maxAdditional = input.originalCommissionCents - input.alreadyClawedBackCents;
  const deltaClawbackCents = Math.max(0, Math.min(maxAdditional, targetTotalClawback - input.alreadyClawedBackCents));
  const newTotalClawedBackCents = input.alreadyClawedBackCents + deltaClawbackCents;
  const remainingCommissionCents = input.originalCommissionCents - newTotalClawedBackCents;

  return {
    deltaClawbackCents,
    newTotalClawedBackCents,
    remainingCommissionCents,
    isFullyReversed: remainingCommissionCents === 0 && input.originalCommissionCents > 0,
  };
}
