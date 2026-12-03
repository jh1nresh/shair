'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Code2,
  Cookie,
  CreditCard,
  Download,
  Lock,
  RefreshCcw,
  ShieldAlert,
  Sparkles,
  Terminal,
  Webhook,
} from 'lucide-react';
import { ShairMark } from './PoweredByBadge';

const FLOW_STEPS = [
  {
    id: 'click',
    step: '01',
    label: 'Partner Link Click',
    badge: '?via=sarah',
    icon: Sparkles,
    title: 'Visitor lands via ?via=sarah',
    desc: 'Your 2.1 KB first-party script validates the handle against strict alphanumeric rules (blocking XSS/cookie injection) and logs the click.',
    code: `GET https://yourapp.com/?via=sarah
→ <script src="https://shair.yourapp.com/shair.js" data-program="pulseflow">
→ POST /api/track/click  { code: "sarah", visitorId: "vis_8k39a2" }
← 201 Created  { attributed: true, cookieWindowDays: 60 }`,
  },
  {
    id: 'cookie',
    step: '02',
    label: 'First-Party Cookie',
    badge: '60d SameSite=Lax',
    icon: Cookie,
    title: 'Zero third-party trackers, ad-blocker resilient',
    desc: 'Shair stores a clean first-party cookie and exposes window.Shair.referral so your backend passes attribution directly into Stripe Checkout.',
    code: `Set-Cookie: shair_ref=sarah; Path=/; Max-Age=5184000; SameSite=Lax

// In your Checkout Session creation:
const session = await stripe.checkout.sessions.create({
  client_reference_id: window.Shair.referral, // "sarah"
  metadata: { shair_referral: window.Shair.referral },
  mode: "subscription",
  line_items: [{ price: "price_pro_monthly", quantity: 1 }],
});`,
  },
  {
    id: 'webhook',
    step: '03',
    label: 'Stripe Webhook',
    badge: 'HMAC-SHA256',
    icon: Webhook,
    title: 'Verified, idempotent, integer-cent commission',
    desc: 'Shair verifies stripe-signature with constant-time HMAC, enforces 5-minute replay tolerance, deduplicates event IDs, and checks self-referral fraud.',
    code: `POST /api/webhooks/stripe
stripe-signature: t=1796298800,v1=9f4a2e...8c11
event: invoice.paid  (evt_1Qx92... | amount_paid: 19900 cents)

→ Fraud check: clean (different email, domain & IP)
→ Math (BigInt): (19900n * 3000n + 5000n) / 10000n = 5970 cents ($59.70)
← 200 OK  { status: "processed", commissionCents: 5970 }`,
  },
  {
    id: 'clawback',
    step: '04',
    label: 'Auto Clawback & Payout',
    badge: 'Proportional Math',
    icon: RefreshCcw,
    title: 'Refunds auto-reverse commissions to the cent',
    desc: 'When a customer refunds 50% or voids an invoice, Shair proportionally claws back pending commission with zero negative drift — then exports Wise/PayPal CSV.',
    code: `POST /api/webhooks/stripe
event: charge.refunded  (amount_refunded: 9950 / 19900 cents = 50%)

→ Proportional clawback: -2985 cents (-$29.85)
→ Net payable to @sarah:  2985 cents ($29.85)
→ CSV Export: Wise / PayPal / Stripe Connect ready in 1 click`,
  },
] as const;

function calcRewardfulMonthly(affiliateMrr: number): number {
  if (affiliateMrr <= 7500) return 49;
  if (affiliateMrr <= 15000) return 99;
  return 149;
}

function calcToltMonthly(affiliateMrr: number): number {
  if (affiliateMrr <= 10000) return 49;
  if (affiliateMrr <= 25000) return 99;
  return 199;
}

function calcFirstPromoterMonthly(affiliateMrr: number): number {
  if (affiliateMrr <= 5000) return 49;
  if (affiliateMrr <= 15000) return 99;
  return 149;
}

export function LandingClient() {
  const [activeStep, setActiveStep] = useState(0);
  const [affiliateMrr, setAffiliateMrr] = useState(18000);
  const [commissionRate, setCommissionRate] = useState(30);

  const rewardfulMonthly = calcRewardfulMonthly(affiliateMrr);
  const toltMonthly = calcToltMonthly(affiliateMrr);
  const firstPromoterMonthly = calcFirstPromoterMonthly(affiliateMrr);
  const shairCloudMonthly = 29;

  const annualSavingsSelfHostVsRewardful = rewardfulMonthly * 12;
  const annualSavingsSelfHostVsTolt = toltMonthly * 12;
  const annualSavingsCloudVsTolt = (toltMonthly - shairCloudMonthly) * 12;

  const monthlyPartnerPayout = Math.round((affiliateMrr * commissionRate) / 100);
  const netFounderMrr = affiliateMrr - monthlyPartnerPayout;

  const step = FLOW_STEPS[activeStep];

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#121417]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#E5E2DC]/90 bg-[#FAF9F6]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <ShairMark className="h-7 w-7" />
            <span className="text-lg font-semibold tracking-tight text-[#121417]">
              Shair
            </span>
            <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-800 sm:inline-block">
              OSS · AGPL-3.0
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#4B5563] md:flex">
            <a href="#flow" className="transition hover:text-[#121417]">
              How it Works
            </a>
            <a href="#calculator" className="transition hover:text-[#121417]">
              Savings Calculator
            </a>
            <a href="#pricing" className="transition hover:text-[#121417]">
              Pricing
            </a>
            <Link href="/join/pulseflow" className="transition hover:text-[#121417]">
              Join Demo
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/portal"
              className="rounded-lg border border-[#E5E2DC] bg-white px-3.5 py-2 text-sm font-medium text-[#121417] transition hover:border-[#CFCBC2] hover:bg-[#F3F1EC]"
            >
              Partner Portal
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#121417] px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#23272F]"
            >
              Founder Dashboard
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Editorial Hero */}
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-16 md:pt-24">
        <div className="grid items-start gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E5E2DC] bg-white px-3 py-1 text-xs font-medium text-[#4B5563] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Open-source Rewardful, Tolt &amp; FirstPromoter alternative
            </div>

            <h1 className="mt-6 font-serif text-5xl leading-[1.04] tracking-tight text-[#121417] sm:text-6xl">
              Stripe affiliate tracking,{' '}
              <span className="italic text-emerald-700">without the $149/mo tax.</span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#4B5563] sm:text-lg">
              Drop one 2&nbsp;KB first-party script onto your SaaS, connect Stripe webhooks,
              and get exact integer-cent recurring commissions, automatic refund clawbacks,
              self-referral fraud checks, and a partner portal — self-hosted for $0 or
              managed Cloud Pro for $29/mo with 0% revenue cut.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(5,150,105,0.3)] transition hover:bg-emerald-700"
              >
                Launch Live Founder Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/portal"
                className="inline-flex items-center gap-2 rounded-xl border border-[#D8D4CC] bg-white px-5 py-3 text-sm font-semibold text-[#121417] transition hover:border-[#121417]"
              >
                Inspect Partner Portal
              </Link>
              <Link
                href="/join/pulseflow"
                className="inline-flex items-center gap-1.5 px-3 py-3 text-sm font-medium text-[#4B5563] underline decoration-[#D8D4CC] underline-offset-4 transition hover:text-[#121417]"
              >
                Public Signup Page
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-2 gap-4 border-t border-[#E5E2DC] pt-6 sm:grid-cols-4">
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums text-[#121417]">
                  0%
                </div>
                <div className="text-xs text-[#71717A]">Revenue share cut</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums text-[#121417]">
                  &lt; 2.2 KB
                </div>
                <div className="text-xs text-[#71717A]">First-party shair.js</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums text-[#121417]">
                  100%
                </div>
                <div className="text-xs text-[#71717A]">Integer-cent math</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums text-[#121417]">
                  1 min
                </div>
                <div className="text-xs text-[#71717A]">Docker self-host</div>
              </div>
            </div>
          </div>

          {/* Right Hero Card: Live Install & Attribution Receipt */}
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white shadow-[0_12px_32px_rgba(18,20,23,0.06)]">
              <div className="flex items-center justify-between border-b border-[#E5E2DC] bg-[#F3F1EC]/70 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-emerald-700" />
                  <span className="font-mono text-xs font-medium text-[#121417]">
                    1-line install + Stripe Checkout
                  </span>
                </div>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                  LIVE SPEC
                </span>
              </div>

              <div className="bg-[#0E1116] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
                <div className="text-[#71717A]">
                  {'<!-- 1. Drop into <head> on your marketing site -->'}
                </div>
                <div className="mt-1 text-emerald-300">
                  {'<script src="/shair.js" data-program="pulseflow" async></script>'}
                </div>
                <div className="mt-4 text-[#71717A]">
                  {'// 2. Pass referral into Stripe Checkout'}
                </div>
                <div className="mt-1 text-[#CBD5E1]">
                  {'const { client_reference_id, metadata } ='}
                </div>
                <div className="text-emerald-300">
                  {'  window.Shair.getCheckoutParams();'}
                </div>
              </div>

              {/* Live Ledger Preview Strip */}
              <div className="divide-y divide-[#E5E2DC] px-4 py-1 text-xs">
                <div className="flex items-center justify-between py-3">
                  <div>
                    <div className="font-medium text-[#121417]">
                      invoice.paid · <span className="font-mono text-[#4B5563]">?via=sarah</span>
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      HMAC verified · idempotent · clean fraud check
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-semibold text-emerald-700">+$89.70</div>
                    <div className="text-[11px] text-[#71717A]">30% of $299.00</div>
                  </div>
                </div>
                <div className="flex items-center justify-between py-3">
                  <div>
                    <div className="font-medium text-[#121417]">
                      charge.refunded · <span className="font-mono text-[#4B5563]">?via=elena</span>
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      33.3% partial refund · proportional clawback
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-semibold text-rose-600">−$30.00</div>
                    <div className="text-[11px] text-[#71717A]">$60.00 net due</div>
                  </div>
                </div>
                <div className="flex items-center justify-between py-3">
                  <div>
                    <div className="font-medium text-[#121417]">
                      self_referral_email · <span className="font-mono text-[#4B5563]">?via=kyle</span>
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Canonicalized +alias match auto-blocked
                    </div>
                  </div>
                  <span className="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-medium text-rose-700">
                    BLOCKED
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Tracking Flow Preview */}
      <section id="flow" className="border-y border-[#E5E2DC] bg-white py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Interactive Pipeline Preview
              </p>
              <h2 className="mt-2 font-serif text-3xl tracking-tight text-[#121417] sm:text-4xl">
                From <span className="font-mono text-2xl sm:text-3xl">?via=partner</span> to
                verified payout in 4 deterministic steps.
              </h2>
            </div>
            <Link
              href="/dashboard?tab=simulator"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Run this live in the Webhook Simulator
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="space-y-2.5 lg:col-span-5">
              {FLOW_STEPS.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === activeStep;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveStep(idx)}
                    className={`w-full rounded-xl border p-4 text-left transition ${
                      active
                        ? 'border-emerald-600 bg-emerald-50/50 shadow-sm'
                        : 'border-[#E5E2DC] bg-[#FAF9F6] hover:border-[#CFCBC2] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-semibold ${
                            active
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white text-[#4B5563] border border-[#E5E2DC]'
                          }`}
                        >
                          {item.step}
                        </span>
                        <span className="text-sm font-semibold text-[#121417]">
                          {item.label}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono text-[11px] text-[#4B5563] border border-[#E5E2DC]">
                        <Icon className="h-3 w-3 text-emerald-600" />
                        {item.badge}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-[#E5E2DC] bg-[#FAF9F6] p-6 lg:col-span-7">
              <div>
                <div className="flex items-center gap-2 font-mono text-xs font-medium text-emerald-700">
                  <span>STEP {step.step}</span>
                  <span>·</span>
                  <span>{step.badge}</span>
                </div>
                <h3 className="mt-2 text-xl font-semibold text-[#121417]">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#4B5563]">{step.desc}</p>

                <pre className="mt-5 overflow-x-auto rounded-xl bg-[#0E1116] p-4 font-mono text-xs leading-relaxed text-emerald-200">
                  <code>{step.code}</code>
                </pre>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[#E5E2DC] pt-4 text-xs text-[#71717A]">
                <span>Click any step on the left to inspect exact payloads</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveStep((prev) => (prev + 1) % FLOW_STEPS.length)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-white px-3 py-1.5 font-medium text-[#121417] transition hover:border-[#121417]"
                  >
                    Next Step
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Affiliate Revenue & Savings Calculator */}
      <section id="calculator" className="mx-auto max-w-6xl px-6 py-20">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Live Savings Calculator
          </p>
          <h2 className="mt-2 font-serif text-3xl tracking-tight text-[#121417] sm:text-4xl">
            Stop paying a SaaS tier penalty just because your affiliates perform.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#4B5563]">
            Rewardful, Tolt, and FirstPromoter bump you from $49/mo to $99–$199/mo as your
            affiliate MRR grows. Shair charges $0 self-hosted or a flat $29/mo Cloud Pro at
            any volume.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="rounded-2xl border border-[#E5E2DC] bg-white p-6 shadow-[0_2px_10px_rgba(18,20,23,0.03)] lg:col-span-5">
            <div>
              <div className="flex items-baseline justify-between">
                <label
                  htmlFor="mrr-slider"
                  className="text-sm font-semibold text-[#121417]"
                >
                  Affiliate-Driven MRR
                </label>
                <span className="font-mono text-2xl font-semibold tabular-nums text-emerald-700">
                  ${affiliateMrr.toLocaleString()}/mo
                </span>
              </div>
              <input
                id="mrr-slider"
                type="range"
                min={2000}
                max={60000}
                step={1000}
                value={affiliateMrr}
                onChange={(e) => setAffiliateMrr(Number(e.target.value))}
                className="shair-slider mt-3 w-full"
              />
              <div className="mt-1.5 flex justify-between font-mono text-[11px] text-[#71717A]">
                <span>$2k</span>
                <span>$15k</span>
                <span>$30k</span>
                <span>$60k</span>
              </div>
            </div>

            <div className="mt-7">
              <div className="flex items-baseline justify-between">
                <label
                  htmlFor="rate-slider"
                  className="text-sm font-semibold text-[#121417]"
                >
                  Partner Commission Rate
                </label>
                <span className="font-mono text-xl font-semibold tabular-nums text-[#121417]">
                  {commissionRate}%
                </span>
              </div>
              <input
                id="rate-slider"
                type="range"
                min={10}
                max={40}
                step={5}
                value={commissionRate}
                onChange={(e) => setCommissionRate(Number(e.target.value))}
                className="shair-slider mt-3 w-full"
              />
              <div className="mt-1.5 flex justify-between font-mono text-[11px] text-[#71717A]">
                <span>10%</span>
                <span>20%</span>
                <span>30%</span>
                <span>40%</span>
              </div>
            </div>

            <div className="mt-7 rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] p-4">
              <div className="flex items-center justify-between text-xs text-[#4B5563]">
                <span>Monthly Partner Commissions</span>
                <span className="font-mono font-semibold tabular-nums text-[#121417]">
                  ${monthlyPartnerPayout.toLocaleString()}/mo
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-[#4B5563]">
                <span>Net Founder Revenue Kept</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-700">
                  ${netFounderMrr.toLocaleString()}/mo
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-[#E5E2DC] pt-2 text-xs text-[#4B5563]">
                <span>Shair Platform Cut</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-700">
                  $0.00 (0%)
                </span>
              </div>
            </div>
          </div>

          {/* Comparison Table */}
          <div className="rounded-2xl border border-[#E5E2DC] bg-white p-6 shadow-[0_2px_10px_rgba(18,20,23,0.03)] lg:col-span-7">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="text-xs font-medium text-emerald-900">
                  Annual Savings (Self-Hosted vs Tolt)
                </div>
                <div className="mt-1 font-mono text-3xl font-semibold tabular-nums text-emerald-700">
                  ${annualSavingsSelfHostVsTolt.toLocaleString()}/yr
                </div>
                <div className="mt-1 text-xs text-emerald-900/75">
                  vs Rewardful: ${annualSavingsSelfHostVsRewardful.toLocaleString()}/yr saved
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] p-4">
                <div className="text-xs font-medium text-[#4B5563]">
                  Annual Savings (Cloud Pro $29/mo vs Tolt)
                </div>
                <div className="mt-1 font-mono text-3xl font-semibold tabular-nums text-[#121417]">
                  ${annualSavingsCloudVsTolt.toLocaleString()}/yr
                </div>
                <div className="mt-1 text-xs text-[#71717A]">
                  Flat $29/mo — never tier-gated by your MRR
                </div>
              </div>
            </div>

            <div className="mt-6 overflow-hidden rounded-xl border border-[#E5E2DC]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E5E2DC] bg-[#FAF9F6] text-xs font-semibold text-[#4B5563]">
                  <tr>
                    <th className="px-4 py-2.5">Platform</th>
                    <th className="px-4 py-2.5 text-right">Monthly Cost</th>
                    <th className="px-4 py-2.5 text-right">Annual Cost</th>
                    <th className="px-4 py-2.5 text-right">Self-Hostable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E2DC] font-mono text-xs tabular-nums">
                  <tr className="bg-emerald-50/40">
                    <td className="px-4 py-3 font-sans font-semibold text-emerald-900">
                      Shair Community (AGPL-3.0)
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700">$0</td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700">$0</td>
                    <td className="px-4 py-3 text-right font-sans font-medium text-emerald-700">
                      Yes (Docker)
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-sans font-semibold text-[#121417]">
                      Shair Cloud Pro
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#121417]">
                      ${shairCloudMonthly}
                    </td>
                    <td className="px-4 py-3 text-right text-[#121417]">
                      ${(shairCloudMonthly * 12).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-sans text-[#4B5563]">
                      Managed / EE
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-sans text-[#4B5563]">Rewardful</td>
                    <td className="px-4 py-3 text-right text-[#4B5563]">${rewardfulMonthly}</td>
                    <td className="px-4 py-3 text-right text-[#4B5563]">
                      ${(rewardfulMonthly * 12).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-sans text-[#71717A]">No</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-sans text-[#4B5563]">Tolt</td>
                    <td className="px-4 py-3 text-right text-[#4B5563]">${toltMonthly}</td>
                    <td className="px-4 py-3 text-right text-[#4B5563]">
                      ${(toltMonthly * 12).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-sans text-[#71717A]">No</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-sans text-[#4B5563]">FirstPromoter</td>
                    <td className="px-4 py-3 text-right text-[#4B5563]">
                      ${firstPromoterMonthly}
                    </td>
                    <td className="px-4 py-3 text-right text-[#4B5563]">
                      ${(firstPromoterMonthly * 12).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-sans text-[#71717A]">No</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Proof Grid */}
      <section className="border-t border-[#E5E2DC] bg-white py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: CreditCard,
                title: 'Integer-Cent Precision',
                desc: 'BigInt half-up rounding in cents with proportional refund clawbacks — zero floating-point drift across partial refunds.',
              },
              {
                icon: Lock,
                title: 'HMAC & Replay Defense',
                desc: 'Constant-time stripe-signature verification, 5-minute timestamp window, and atomic DB primary-key event deduplication.',
              },
              {
                icon: ShieldAlert,
                title: 'Built-In Anti-Fraud',
                desc: 'Automatically blocks +alias self-referrals, flags same-company corporate domains, and catches IP click spikes.',
              },
              {
                icon: Download,
                title: '1-Click Payout CSV',
                desc: 'Mark affiliate payout batches paid atomically and export formula-safe CSVs formatted for Wise, PayPal, and Stripe Connect.',
              },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl border border-[#E5E2DC] bg-[#FAF9F6] p-5"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5E2DC] bg-white text-emerald-700">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-[#121417]">{f.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563]">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Open-Core Cloud Pricing */}
      <section id="pricing" className="mx-auto max-w-6xl px-6 py-20">
        <div className="text-center">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Open-Core Pricing
          </p>
          <h2 className="mt-2 font-serif text-3xl tracking-tight text-[#121417] sm:text-4xl">
            Free forever to self-host. Flat $29/mo if you want us to run it.
          </h2>
        </div>

        <div className="mx-auto mt-10 grid max-w-4xl gap-6 md:grid-cols-2">
          {/* Community */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#E5E2DC] bg-white p-7">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#121417]">
                  Self-Hosted Community
                </span>
                <span className="rounded-full bg-[#F3F1EC] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#4B5563]">
                  AGPL-3.0
                </span>
              </div>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="font-mono text-4xl font-semibold tabular-nums text-[#121417]">
                  $0
                </span>
                <span className="text-sm text-[#71717A]">/ month · 0% revenue cut</span>
              </div>
              <p className="mt-2 text-xs text-[#4B5563]">
                Deploy with SQLite or PostgreSQL via Docker Compose in under 60 seconds.
              </p>

              <ul className="mt-6 space-y-2.5 text-sm text-[#4B5563]">
                {[
                  'Unlimited programs, affiliates, clicks & conversions',
                  '2 KB first-party /shair.js attribution script',
                  'Stripe HMAC webhooks + proportional refund clawbacks',
                  'Self-referral, corporate domain & IP spike anti-fraud',
                  'Partner portal (/portal) + public signup (/join)',
                  '1-click Wise / PayPal / Stripe CSV payout export',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <Link
              href="/dashboard"
              className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#121417] bg-white px-4 py-2.5 text-sm font-semibold text-[#121417] transition hover:bg-[#121417] hover:text-white"
            >
              <Code2 className="h-4 w-4" />
              Try Local Workspace Now
            </Link>
          </div>

          {/* Cloud Pro */}
          <div className="flex flex-col justify-between rounded-2xl border-2 border-emerald-600 bg-white p-7 shadow-[0_12px_32px_rgba(5,150,105,0.10)]">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#121417]">Shair Cloud Pro</span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                  0% REV CUT
                </span>
              </div>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="font-mono text-4xl font-semibold tabular-nums text-[#121417]">
                  $29
                </span>
                <span className="text-sm text-[#71717A]">/ month flat · any MRR volume</span>
              </div>
              <p className="mt-2 text-xs text-[#4B5563]">
                Managed Postgres hosting + commercial <code className="font-mono">ee/</code>{' '}
                modules for scaling SaaS teams.
              </p>

              <ul className="mt-6 space-y-2.5 text-sm text-[#4B5563]">
                {[
                  'Everything in Self-Hosted Community',
                  'Remove "Powered by Shair" badge (white-label portal)',
                  'Custom partner domain (partners.yourapp.com)',
                  'Automated Stripe Connect & Wise 1-click payouts',
                  'Multi-program team roles (Owner, Finance, Manager)',
                  'Managed backups, SOC2-ready audit trail & priority support',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <Link
              href="/dashboard?tab=install"
              className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Inspect Pro &amp; Self-Host Setup
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E5E2DC] bg-white py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-xs text-[#71717A] sm:flex-row">
          <div className="flex items-center gap-2">
            <ShairMark className="h-5 w-5" />
            <span className="font-medium text-[#121417]">Shair</span>
            <span>· Open-source Stripe affiliate engine (AGPL-3.0)</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/dashboard" className="hover:text-[#121417]">
              Founder Dashboard
            </Link>
            <Link href="/portal" className="hover:text-[#121417]">
              Partner Portal
            </Link>
            <Link href="/join/pulseflow" className="hover:text-[#121417]">
              Join Program
            </Link>
            <a href="/shair.js" className="font-mono hover:text-[#121417]">
              /shair.js
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
