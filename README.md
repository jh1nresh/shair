# Shair

**Open-source Rewardful, Tolt & FirstPromoter alternative — Stripe-native SaaS affiliate & referral tracking.**

**Live Demo:** [https://shair.jeezlabs.io](https://shair.jeezlabs.io) · **Founder Dashboard:** [https://shair.jeezlabs.io/dashboard](https://shair.jeezlabs.io/dashboard) · **Partner Portal:** [https://shair.jeezlabs.io/portal](https://shair.jeezlabs.io/portal) · **Public Signup:** [https://shair.jeezlabs.io/join/pulseflow](https://shair.jeezlabs.io/join/pulseflow)

Drop a 2 KB first-party tracking script onto your SaaS, point Stripe webhooks at Shair, and run a full affiliate program with exact integer-cent recurring commissions, automatic proportional refund clawbacks, built-in anti-fraud protection, a partner portal, and 1-click CSV payouts — **self-hosted for $0/mo (AGPL-3.0)** or managed on **Shair Cloud Pro ($29/mo flat, 0% revenue cut)**.

![Shair Landing Page](./docs/shair-landing-unslop.png)

![Shair Founder Dashboard](./docs/shair-dashboard-unslop.png)

---

## Why Shair?

Most Stripe affiliate tools charge **$49–$199/mo** and automatically bump your plan tier as soon as your affiliates start driving meaningful MRR.

| Feature | Shair Community (Self-Hosted) | Shair Cloud Pro | Rewardful | Tolt | FirstPromoter |
| --- | --- | --- | --- | --- | --- |
| **Pricing** | **$0 / forever** | **$29 / mo flat** | $49 – $149 / mo | $49 – $199 / mo | $49 – $149 / mo |
| **Revenue Cut** | **0%** | **0%** | 0% (MRR tier caps) | 0% (MRR tier caps) | 0% (MRR tier caps) |
| **Open Source (AGPL-3.0)** | Yes | Yes + `ee/` | No | No | No |
| **First-Party 2 KB Script (`/shair.js`)** | Yes | Yes | Yes | Yes | Yes |
| **Integer-Cent Math & Proportional Refund Clawbacks** | Yes (BigInt) | Yes (BigInt) | Yes | Yes | Yes |
| **Built-In Anti-Fraud (Self-Referral + Domain + IP Spikes)** | Yes | Yes | Paid tiers | Paid tiers | Paid tiers |
| **Partner Portal (`/portal`) & Public Signup (`/join`)** | Yes | White-label + custom domain | Yes | Yes | Yes |
| **Built-In Webhook & Attribution Simulator** | Yes | Yes | No | No | No |
| **Wise / PayPal / Stripe Connect CSV Payouts** | Yes | Yes + Auto-Payouts | Yes | Yes | Yes |

---

## 1-Command Quickstart

### Local (Node 22 + Zero-Config SQLite)

```bash
git clone https://github.com/jh1nresh/shair.git
cd shair
cp .env.example .env.local
npm install && npm run dev
```

Open **`http://localhost:3104`**:
- **Landing & Savings Calculator**: `http://localhost:3104/`
- **Founder Admin Console**: `http://localhost:3104/dashboard` (demo password: `shair-demo-admin`, or 1-click Demo sign-in)
- **Affiliate Partner Portal**: `http://localhost:3104/portal` (1-click demo partners: `@sarah`, `@marcus`, `@elena`)
- **Public Affiliate Signup**: `http://localhost:3104/join/pulseflow`

### 1-Minute Docker Self-Hosting (SQLite + Postgres Schema Ready)

```bash
docker compose up -d --build
```

---

## 2-Step SaaS Integration

### 1. Add the 2 KB First-Party Attribution Script

```html
<script
  src="https://shair.yourapp.com/shair.js"
  data-program="pulseflow"
  data-cookie-days="60"
  async
></script>
```

When a visitor lands via `https://yourapp.com/?via=sarah` (or `?ref=sarah`):
1. `shair.js` validates the handle against strict alphanumeric rules (neutralizing XSS/cookie injection).
2. Sets a first-party cookie (`shair_ref=sarah; SameSite=Lax; Max-Age=...`).
3. Logs click analytics to `POST /api/track/click` and exposes `window.Shair.referral`.

### 2. Pass Attribution into Stripe Checkout

```ts
const { client_reference_id, metadata } = window.Shair?.getCheckoutParams?.() ?? {};

const session = await stripe.checkout.sessions.create({
  mode: 'subscription',
  client_reference_id,
  metadata, // { shair_referral: "sarah", shair_visitor_id: "vis_..." }
  line_items: [{ price: 'price_pro_monthly', quantity: 1 }],
  success_url: 'https://yourapp.com/welcome',
  cancel_url: 'https://yourapp.com/pricing',
});
```

### 3. Point Stripe Webhooks to `/api/webhooks/stripe`

Subscribe to:
- `checkout.session.completed`
- `invoice.paid`
- `charge.refunded`
- `invoice.voided`

Shair verifies every request with constant-time **HMAC-SHA256** (`stripe-signature`), enforces a **5-minute replay tolerance window**, deduplicates event IDs atomically via `PRIMARY KEY (stripe_event_id)` + `UNIQUE (stripe_invoice_id)`, evaluates anti-fraud rules, computes commissions in **exact integer cents (`BigInt`)**, and proportionally claws back pending commissions on partial or full refunds.

---

## Architecture & Security Guarantees

- **Zero Floating-Point Drift**: All money is stored and computed in integer cents (`src/lib/commission.ts`) with BigInt half-up rounding. Partial refund sequences summing to 100% always reverse 100% of the commission with zero 1-cent leftover or negative balances.
- **Strict Webhook Hardening**: Constant-time `crypto.timingSafeEqual` HMAC-SHA256 verification, replay timestamp tolerance (`±300s`), and atomic DB-level event & invoice idempotency (`src/lib/stripe-webhook.ts`, `src/lib/processor.ts`).
- **Anti-Fraud Engine**: Canonicalizes emails (`+alias` and Gmail dot stripping) to block self-referrals, flags same-company corporate domain referrals while ignoring public consumer email providers, catches IP velocity spikes, and blocks inactive/unknown handles (`src/lib/fraud.ts`).
- **Strict Admin / Partner Auth Isolation**: Partner A's signed session token or portal access key can only read Partner A's earnings — requesting Partner B's portal or any founder campaign/payout endpoint returns `403 Forbidden` (`src/lib/auth.ts`).
- **Formula-Safe CSV Exports**: Wise / PayPal / Stripe Connect CSV exports escape RFC 4180 quotes and neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`).

---

## Open-Core Model (`ee/`)

| Capability | Community (AGPL-3.0) | Shair Cloud Pro ($29/mo) |
| --- | --- | --- |
| Unlimited programs, affiliates & clicks | Included | Included |
| 0% revenue cut at any MRR | Included | Included |
| Stripe HMAC webhooks & refund clawbacks | Included | Included |
| Built-in anti-fraud & Webhook Simulator | Included | Included |
| Wise / PayPal / Stripe CSV payout export | Included | Included |
| Remove `Powered by Shair` partner badge | — | Included (`ee/`) |
| Custom partner portal domain (`partners.yourapp.com`) | — | Included (`ee/`) |
| Automated Stripe Connect & Wise payouts | — | Included (`ee/`) |
| Multi-program team RBAC | — | Included (`ee/`) |

---

## Testing & Verification

```bash
npm run typecheck   # Strict TypeScript check
npm test            # Vitest unit, property/invariant (1,000+ randomized math trials), HMAC, fraud & isolation suite
npm run build       # Production Next.js standalone build
```

---

## License

Shair Community Edition is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** — see [LICENSE](./LICENSE). Commercial modules under `ee/` require a Shair Cloud Pro or Enterprise license.
