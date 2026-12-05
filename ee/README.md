# Shair Enterprise Edition (`ee/`)

Defines the Open-Core boundary between **Shair Community Edition (AGPL-3.0)** and **Shair Cloud Pro / Enterprise**.

- **Community Edition (`AGPL-3.0`)**: Unlimited programs, affiliates, clicks, Stripe webhooks, proportional refund clawbacks, anti-fraud, webhook simulator, partner portal (with `Powered by Shair` badge), and CSV payout exports.
- **Commercial Pro / Enterprise (`SHAIR_LICENSE_KEY=shair_pro_...` or `shair_ent_...`)**:
  1. White-label partner portal (`removePoweredByBadge`)
  2. Custom portal domain (`customPortalDomain`)
  3. Automated Stripe Connect & Wise payout rails (`automatedStripeConnectPayouts`, `automatedWisePayouts`)
  4. Multi-program team RBAC (`multiProgramRbac`, Enterprise tier)

Enforced mechanically in `tests/repo-invariants.test.ts` (zero `src/` coupling to `ee/enterprise-hooks.ts`, zero `ee/` imports from `src/`).
