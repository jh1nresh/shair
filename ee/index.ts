export interface EnterpriseCapabilities {
  tier: 'community' | 'pro' | 'enterprise';
  removePoweredByBadge: boolean;
  customPortalDomain: string | null;
  automatedStripeConnectPayouts: boolean;
  automatedWisePayouts: boolean;
  multiProgramRbac: boolean;
}

export function getLicenseTier(): 'community' | 'pro' | 'enterprise' {
  const key = (process.env.SHAIR_LICENSE_KEY ?? '').trim();
  if (key.startsWith('shair_ent_') && key.length >= 20) {
    return 'enterprise';
  }
  if (key.startsWith('shair_pro_') && key.length >= 20) {
    return 'pro';
  }
  return 'community';
}

export function isProLicensed(): boolean {
  return getLicenseTier() !== 'community';
}

export function getEnterpriseCapabilities(): EnterpriseCapabilities {
  const tier = getLicenseTier();
  const isPro = tier !== 'community';
  const customDomain = (process.env.SHAIR_CUSTOM_PORTAL_DOMAIN ?? '').trim() || null;

  return {
    tier,
    removePoweredByBadge: isPro,
    customPortalDomain: isPro ? customDomain : null,
    automatedStripeConnectPayouts: isPro,
    automatedWisePayouts: isPro,
    multiProgramRbac: tier === 'enterprise',
  };
}
