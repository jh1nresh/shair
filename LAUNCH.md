# Shair — Launch Kit

Ready-to-post launch copy for X/Twitter, Hacker News (Show HN), and `r/selfhosted`.

---

## 1. X / Twitter Launch Thread

**Tweet 1 (Hook):**
Stop paying $49–$149/mo for Rewardful or $199/mo for Tolt just to track `?via=partner` on Stripe.

Today I'm open-sourcing **Shair** — a Stripe-native SaaS affiliate & referral engine you can self-host in 60 seconds (AGPL-3.0, 0% revenue cut).

Here's what's inside 🧵👇

**Tweet 2 (The Problem):**
Every indie SaaS hits the same wall:
1. You launch an affiliate program.
2. Affiliates start bringing real MRR.
3. Your affiliate SaaS bumps you from $49 → $99 → $149–$199/mo just for reading Stripe webhooks and setting a cookie.

Attribution shouldn't carry a growth tax.

**Tweet 3 (How Shair Works — 2 Steps):**
Integration takes 2 minutes:

1) Drop a 2 KB first-party script:
`<script src="/shair.js" data-program="yourapp"></script>`

2) Pass `window.Shair.getCheckoutParams()` into Stripe Checkout (`client_reference_id` + `metadata.shair_referral`).

Done. Zero third-party cookie bloat.

**Tweet 4 (The Hard Parts Done Right):**
We built the boring financial plumbing carefully so you don't get burned:
- Exact integer-cent BigInt commission math (zero floating-point drift)
- Proportional refund clawbacks on `charge.refunded` & `invoice.voided`
- Constant-time HMAC-SHA256 webhook verification + replay window + atomic event-ID idempotency
- Anti-fraud: blocks `+alias` self-referrals, flags same-company domains & IP click spikes

**Tweet 5 (Partner Portal + Simulator):**
Out of the box you get:
- Public partner signup (`/join/[program]`)
- Isolated affiliate partner portal (`/portal`) with 1-click link copy, clicks, conversions & payout history
- Built-in Webhook Simulator (test Click → Paid Invoice → 50% Refund → Replay Idempotency with zero Stripe keys)
- 1-click CSV export for Wise, PayPal & Stripe Connect

**Tweet 6 (CTA):**
100% open source under AGPL-3.0 (SQLite instant local boot + Postgres & Docker Compose ready).
Self-host free forever, or use managed Cloud Pro for a flat $29/mo with 0% revenue cut.

Live demo: https://shair.jeezlabs.io
Repo: https://github.com/jh1nresh/shair
Try it locally in 1 command: `npm install && npm run dev`

---

## 2. Hacker News (Show HN)

**Title:**
Show HN: Shair – Open-source Rewardful/Tolt alternative for Stripe SaaS affiliates

**Body:**
Hi HN,

I built Shair (https://shair.jeezlabs.io | https://github.com/jh1nresh/shair), an open-source (AGPL-3.0) Stripe-native affiliate and referral tracking engine for SaaS products.

Most hosted affiliate tools (Rewardful, Tolt, FirstPromoter) charge $49–$199/mo with MRR tier caps for what is fundamentally four pieces of software:
1. A small first-party script that reads `?via=<code>` and sets a cookie (`/shair.js`, ~2 KB).
2. A hardened Stripe webhook processor for `checkout.session.completed`, `invoice.paid`, `charge.refunded`, and `invoice.voided`.
3. Anti-fraud heuristics (self-referral email/domain checks, IP velocity spikes) and exact integer-cent ledger accounting.
4. A founder admin console + isolated partner portal + CSV payout exports.

Technical details I paid close attention to:
- **Integer-cent BigInt math**: Commission calculations and multi-step proportional refund clawbacks use BigInt half-up rounding in integer cents, property-tested across 1,000 randomized amounts/rates/partial-refund sequences to guarantee zero floating-point drift or negative balances.
- **Webhook & idempotency safety**: Constant-time `crypto.timingSafeEqual` HMAC-SHA256 `stripe-signature` verification, ±300s replay tolerance, `PRIMARY KEY (stripe_event_id)` deduplication, and `UNIQUE (stripe_invoice_id)` so overlapping `checkout.session.completed` + `invoice.paid` deliveries can never double-credit an invoice.
- **Zero-config local boot**: Ships with Next.js App Router + SQLite (`better-sqlite3`) plus a matching PostgreSQL DDL (`db/schema.postgres.sql`) and `docker-compose.yml`.
- **Built-in Webhook Simulator**: You can test Click → Paid Invoice → Partial Refund → Self-Referral block → Event Replay directly in `/dashboard` without setting up live Stripe keys first.

Would love feedback on the webhook edge cases, payout workflows, or anything you'd need to replace a hosted affiliate tool in production.

---

## 3. Reddit (`r/selfhosted`)

**Title:**
Shair — Open-source, self-hosted Stripe SaaS affiliate & referral tracker (Rewardful / Tolt alternative)

**Body:**
If you run a Stripe-based SaaS and don't want to pay $49–$199/mo for Rewardful, Tolt, or FirstPromoter, I just open-sourced **Shair** (AGPL-3.0):

**Live Demo:** https://shair.jeezlabs.io
**GitHub:** https://github.com/jh1nresh/shair

**What it does:**
- **2 KB first-party tracking script (`/shair.js`)**: Reads `?via=` / `?ref=`, sets a configurable first-party cookie (default 60d), tracks clicks, and exposes `window.Shair.getCheckoutParams()` for Stripe Checkout.
- **Stripe Commission & Refund Engine**: Real HMAC-SHA256 webhook verification, replay protection, strict idempotency, recurring duration caps, and automatic proportional commission clawbacks when charges are refunded or invoices voided.
- **Anti-Fraud Guard**: Auto-blocks self-referrals (including Gmail `+alias` & dot tricks), flags same-company domain signups, and detects duplicate IP click spikes.
- **Founder Console + Partner Portal**: Manage programs, approve/pause affiliates, settle payout batches, export formula-safe CSVs for Wise/PayPal/Stripe Connect, and give creators a clean `/portal` + `/join/[program]` page.
- **Zero-friction self-hosting**: Runs on SQLite out of the box or with PostgreSQL via `docker compose up -d`.

Happy to answer questions or take PRs for additional payout providers!
