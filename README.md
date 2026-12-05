# Shair

**Open-source Rewardful, Tolt & FirstPromoter alternative — Stripe-native SaaS affiliate & referral tracking.**

**Live Demo:** [shair.jeezlabs.io](https://shair.jeezlabs.io) · **Founder Console:** [/dashboard](https://shair.jeezlabs.io/dashboard) · **Partner Portal:** [/portal](https://shair.jeezlabs.io/portal) · **Public Signup:** [/join/pulseflow](https://shair.jeezlabs.io/join/pulseflow)

Self-host for **$0/mo (AGPL-3.0)** or run managed on **Shair Cloud Pro ($29/mo flat, 0% revenue cut at any MRR)**.

![Shair Landing Page](./docs/shair-landing-unslop.png)

![Shair Founder Dashboard](./docs/shair-dashboard-unslop.png)

---

## Why Shair?

Most Stripe affiliate tools charge **$49–$199/mo** and force tier upgrades as affiliate MRR grows.

| Feature | Shair Community | Shair Cloud Pro | Rewardful | Tolt | FirstPromoter |
| --- | --- | --- | --- | --- | --- |
| **Pricing** | **$0 / forever** | **$29 / mo flat** | $49 – $149 / mo | $49 – $199 / mo | $49 – $149 / mo |
| **Revenue Cut / MRR Caps** | **0% / None** | **0% / None** | MRR tier caps | MRR tier caps | MRR tier caps |
| **License** | AGPL-3.0 | AGPL-3.0 + `ee/` | Proprietary | Proprietary | Proprietary |
| **2 KB First-Party Script (`/shair.js`)** | Yes | Yes | Yes | Yes | Yes |
| **BigInt Integer-Cent Math & Refund Clawbacks** | Yes | Yes | Yes | Yes | Yes |
| **Anti-Fraud (Self-Referral, Domain, IP Spikes)** | Yes | Yes | Paid tiers | Paid tiers | Paid tiers |
| **Partner Portal (`/portal`) & Signup (`/join`)** | Yes | White-label + custom domain | Yes | Yes | Yes |
| **Built-In HMAC Webhook Simulator** | Yes | Yes | No | No | No |
| **Wise / PayPal / Stripe CSV Payouts** | Yes | Yes + Automated rails | Yes | Yes | Yes |

---

## Quickstart

### Local (Node 22 + SQLite)

```bash
git clone https://github.com/jh1nresh/shair.git
cd shair
cp .env.example .env.local
npm install && npm run dev
```

Open `http://localhost:3104` (demo founder password: `shair-demo-admin`; demo partners: `@sarah`, `@marcus`, `@elena`).

### Docker Self-Hosting

```bash
docker compose up -d --build
```

---

## 2-Step SaaS Integration

1. **Add `/shair.js` to `<head>`:**

```html
<script src="https://shair.yourapp.com/shair.js" data-program="pulseflow" data-cookie-days="60" async></script>
```

2. **Pass `window.Shair.getCheckoutParams()` to Stripe Checkout and point webhooks (`checkout.session.completed`, `invoice.paid`, `charge.refunded`, `invoice.voided`) to `/api/webhooks/stripe`:**

```ts
const { client_reference_id, metadata } = window.Shair?.getCheckoutParams?.() ?? {};
const session = await stripe.checkout.sessions.create({
  mode: 'subscription',
  client_reference_id,
  metadata,
  line_items: [{ price: 'price_pro_monthly', quantity: 1 }],
  success_url: 'https://yourapp.com/welcome',
  cancel_url: 'https://yourapp.com/pricing',
});
```

---

## Verification & Benchmarks

All financial, security, isolation, and repo invariants are enforced mechanically via executable tests (`tests/`):

```bash
npm run typecheck      # Strict TypeScript
npm test               # Unit, property, invariant & repo-rule suite
npm run build          # Production Next.js build
node scripts/bench.mjs # Reproducible SQLite hot-path benchmark
```

See [`ee/README.md`](./ee/README.md) for the Open-Core commercial boundary and [`DESIGN.md`](./DESIGN.md) for UI craft tokens.

---

## License

Shair Community Edition is licensed under **AGPL-3.0** — see [LICENSE](./LICENSE). Commercial modules under `ee/` require a Shair Cloud Pro or Enterprise license.
