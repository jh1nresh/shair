import { getEnterpriseCapabilities } from './index';

export interface AutomatedPayoutRequest {
  payoutId: string;
  provider: 'stripe_connect' | 'wise';
  destinationAccount: string;
  amountCents: number;
  currency: string;
}

export interface AutomatedPayoutResult {
  dispatched: boolean;
  providerTransferId?: string;
  reason?: string;
}

export async function dispatchAutomatedPayout(
  req: AutomatedPayoutRequest
): Promise<AutomatedPayoutResult> {
  const caps = getEnterpriseCapabilities();
  if (req.provider === 'stripe_connect' && !caps.automatedStripeConnectPayouts) {
    return {
      dispatched: false,
      reason: 'Automated Stripe Connect payouts require Shair Cloud Pro or an EE license. Use CSV export in Community Edition.',
    };
  }
  if (req.provider === 'wise' && !caps.automatedWisePayouts) {
    return {
      dispatched: false,
      reason: 'Automated Wise payouts require Shair Cloud Pro or an EE license. Use CSV export in Community Edition.',
    };
  }

  return {
    dispatched: false,
    reason: `Provider integration stub (${req.provider}) ready for ${req.payoutId}. Configure provider API credentials in EE runtime.`,
  };
}

export function resolveCustomPortalUrl(defaultOrigin: string, code: string): string {
  const caps = getEnterpriseCapabilities();
  if (caps.customPortalDomain) {
    const cleanHost = caps.customPortalDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    return `https://${cleanHost}/portal/${encodeURIComponent(code)}`;
  }
  return `${defaultOrigin.replace(/\/+$/, '')}/portal/${encodeURIComponent(code)}`;
}

export type TeamRole = 'owner' | 'finance' | 'partner_manager' | 'viewer';

export function assertProgramRole(role: TeamRole, action: 'payout' | 'program_edit' | 'view'): boolean {
  const caps = getEnterpriseCapabilities();
  if (!caps.multiProgramRbac) {
    // Community edition uses single-owner admin model
    return role === 'owner';
  }
  if (role === 'owner') return true;
  if (role === 'finance') return action === 'payout' || action === 'view';
  if (role === 'partner_manager') return action === 'program_edit' || action === 'view';
  return action === 'view';
}
