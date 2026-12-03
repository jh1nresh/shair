# Shair Enterprise Edition (`ee/`)

This directory defines the clean Open-Core boundary between **Shair Community Edition (AGPL-3.0)** and **Shair Cloud Pro / Enterprise**.

## What is always free & open-source (AGPL-3.0)
- Drop-in first-party tracking script (`/shair.js` + `/api/track/click`)
- Stripe HMAC-SHA256 webhook commission & proportional refund clawback engine
- Anti-fraud engine (self-referral email/domain checks, IP spike detection, code validation)
- Unlimited programs, affiliates, clicks, and referrals with 0% revenue cut
- Affiliate partner portal (`/portal`, `/join/[program]`) with `Powered by Shair` attribution badge
- Manual payout batches + 1-click CSV export (Wise, PayPal, Stripe Connect)

## Commercial Pro / Enterprise features (`ee/`)
1. **White-Label Partner Portal**: Remove the `Powered by Shair` badge (`removePoweredByBadge`).
2. **Custom Affiliate Portal Domain**: Serve the partner portal on `partners.yourapp.com` (`customPortalDomain`).
3. **Automated Payout Rails**: 1-click automated payouts via Stripe Connect transfers & Wise Batch API (`automatedStripeConnectPayouts`, `automatedWisePayouts`).
4. **Multi-Program Team RBAC**: Invite finance, marketing, and support teammates with scoped roles (`multiProgramRbac`).

Set `SHAIR_LICENSE_KEY=shair_pro_...` (or deploy on Shair Cloud Pro at $29/mo, 0% revenue cut) to unlock commercial capabilities.
