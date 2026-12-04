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
  MousePointerClick,
  RefreshCcw,
  ShieldAlert,
  Webhook,
} from 'lucide-react';
import { ShairMark } from './PoweredByBadge';

const FLOW_STEPS = [
  {
    id: 'click',
    step: '01',
    label: 'Partner link click',
    meta: '?via=sarah',
    icon: MousePointerClick,
    title: 'Visitor lands via ?via=sarah',
    desc: 'The 2.1 KB first-party script validates the referral handle against strict alphanumeric rules to prevent cookie injection, then records the click.',
    code: `GET https://yourapp.com/?via=sarah
-> <script src="https://shair.yourapp.com/shair.js" data-program="pulseflow">
-> POST /api/track/click  { code: "sarah", visitorId: "vis_8k39a2" }
<- 201 Created  { attributed: true, cookieWindowDays: 60 }`,
  },
  {
    id: 'cookie',
    step: '02',
    label: 'First-party cookie',
    meta: '60d SameSite=Lax',
    icon: Cookie,
    title: 'Ad-blocker resilient first-party attribution',
    desc: 'Shair writes a first-party cookie and exposes window.Shair.referral so your server passes attribution directly into Stripe Checkout.',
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
    label: 'Stripe webhook',
    meta: 'HMAC-SHA256',
    icon: Webhook,
    title: 'Verified, idempotent integer-cent commission',
    desc: 'Shair verifies stripe-signature with constant-time HMAC, enforces a 5-minute replay window, deduplicates event IDs, and runs self-referral checks.',
    code: `POST /api/webhooks/stripe
stripe-signature: t=1796298800,v1=9f4a2e...8c11
event: invoice.paid  (evt_1Qx92... | amount_paid: 19900 cents)

-> Fraud check: clean (distinct email, domain, IP)
-> Math (BigInt): (19900n * 3000n + 5000n) / 10000n = 5970 cents ($59.70)
<- 200 OK  { status: "processed", commissionCents: 5970 }`,
  },
  {
    id: 'clawback',
    step: '04',
    label: 'Clawback and payout',
    meta: 'Proportional math',
    icon: RefreshCcw,
    title: 'Refunds reverse commissions to the cent',
    desc: 'When a customer refunds part of a charge or voids an invoice, Shair proportionally reduces pending commissions with zero rounding drift and exports payout CSVs.',
    code: `POST /api/webhooks/stripe
event: charge.refunded  (amount_refunded: 9950 / 19900 cents = 50%)

-> Proportional clawback: -2985 cents (-$29.85)
-> Net payable to @sarah:  2985 cents ($29.85)
-> CSV Export: Wise, PayPal, and Stripe Connect ready`,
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
    <div className="min-h-screen bg-[#F5F7FA] text-[#111827]">
      {/* Quiet Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#111827]/8 bg-[#F5F7FA]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2">
            <ShairMark className="h-6 w-6 shrink-0" />
            <span className="text-base font-medium leading-none text-[#111827]">Shair</span>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-normal text-[#4B5565] md:flex">
            <a
              href="#flow"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#111827]"
            >
              How it works
            </a>
            <a
              href="#calculator"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#111827]"
            >
              Savings
            </a>
            <a
              href="#pricing"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#111827]"
            >
              Pricing
            </a>
            <Link
              href="/join/pulseflow"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#111827]"
            >
              Join demo
            </Link>
          </nav>

          <div className="flex items-center gap-6">
            <Link
              href="/portal"
              className="text-sm font-normal text-[#4B5565] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#111827]"
            >
              Partner portal
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex h-[34px] items-center justify-center rounded-[8px] bg-[#1E3A8A] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </header>

      {/* Scene Hero + Rising Ledger Preview */}
      <section className="relative overflow-hidden bg-[#F5F7FA]">
        {/* Right-anchored studio payment-split partner cards scene */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[500px] lg:left-auto lg:right-0 lg:h-[540px] lg:w-[84%] lg:max-w-[1260px]"
          aria-hidden="true"
        >
          <picture>
            <source srcSet="/images/hero-scene.webp" type="image/webp" />
            <img
              src="/images/hero-scene.jpg"
              alt="Matte silver SaaS payment card splitting via two arched metal conduits into two alpine-cobalt partner payout cards"
              width={1376}
              height={768}
              fetchPriority="high"
              className="h-full w-full object-cover object-[72%_54%]"
            />
          </picture>
          {/* Soft blend into Ink Light page on left and right edges without veiling the silver card */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, #F5F7FA 0%, #F5F7FA 16%, rgba(245, 247, 250, 0.82) 30%, rgba(245, 247, 250, 0) 45%, rgba(245, 247, 250, 0) 95%, #F5F7FA 100%)',
            }}
          />
          {/* Soft top and bottom fade into #F5F7FA so there is zero seam under the header or above the ledger card */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, #F5F7FA 0%, rgba(245, 247, 250, 0) 14%, rgba(245, 247, 250, 0) 74%, rgba(245, 247, 250, 0.88) 90%, #F5F7FA 100%)',
            }}
          />
        </div>

        {/* Upper Hero Text Block */}
        <div className="relative z-10 mx-auto max-w-6xl px-6 pt-16 pb-12 sm:pt-24 lg:pt-24 lg:pb-16">
          <div className="max-w-[640px] shair-enter">
            <h1 className="text-[40px] font-medium leading-[1.04] tracking-[-0.03em] text-[#111827] sm:text-[56px] lg:text-[60px]">
              Stripe affiliate tracking without the MRR tax
            </h1>

            <p className="mt-6 max-w-[34rem] text-lg font-normal leading-[28px] text-[#4B5565]">
              First-party 2 KB attribution script, verified Stripe webhooks, exact integer-cent
              commission math, automatic refund clawbacks, and a live partner ledger
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/dashboard"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-[8px] bg-[#1E3A8A] px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40"
              >
                <span>Open founder dashboard</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              </Link>
              <Link
                href="/portal"
                className="inline-flex h-11 items-center justify-center rounded-[8px] border border-[#111827]/10 bg-[#ECEFF4] px-5 text-sm font-medium text-[#111827] transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#111827]/16 hover:bg-[#E2E6EE] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/30"
              >
                Inspect partner portal
              </Link>
            </div>
          </div>
        </div>

        {/* Rising Stripe Commission Ledger Card */}
        <div className="relative z-10 mx-auto max-w-6xl px-6 pb-20 shair-enter-delay-1">
          <div className="overflow-hidden rounded-[16px] border border-[#111827]/8 bg-white shadow-[0_8px_24px_rgba(17,24,39,0.06)]">
            <div className="grid lg:grid-cols-12">
              {/* Install & Checkout Contract */}
              <div className="flex flex-col justify-between border-b border-[#111827]/8 bg-[#ECEFF4]/45 p-6 lg:col-span-5 lg:border-b-0 lg:border-r">
                <div>
                  <div className="flex items-center justify-between text-xs text-[#6B7487]">
                    <span>First-party install</span>
                    <span className="font-mono">shair.js · 2.1 KB</span>
                  </div>

                  <pre className="mt-4 overflow-x-auto rounded-[8px] bg-[#111827] p-4 font-mono text-xs leading-6 text-[#E5E7EB]">
                    <code>{`<!-- 1. Drop into <head> -->
<script
  src="/shair.js"
  data-program="pulseflow"
  async
></script>

// 2. Pass referral to Stripe Checkout
const params = window.Shair.getCheckoutParams();`}</code>
                  </pre>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#111827]/8 pt-4 text-xs text-[#6B7487]">
                  <span>Self-hosted $0 · Cloud Pro $29/mo</span>
                  <a
                    href="/shair.js"
                    className="font-mono text-[#111827] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#1E3A8A]"
                  >
                    /shair.js
                  </a>
                </div>
              </div>

              {/* Precision Integer-Cent Commission Ledger */}
              <div className="p-6 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-[#111827]/8 pb-4">
                  <span className="text-sm font-medium text-[#111827]">
                    Stripe commission ledger
                  </span>
                  <span className="font-mono text-xs text-[#6B7487]">
                    BigInt integer cents · HMAC-SHA256
                  </span>
                </div>

                <div className="divide-y divide-[#111827]/8">
                  <div className="flex items-center justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm text-[#111827]">
                        <span className="font-medium">invoice.paid</span>
                        <span className="font-mono text-xs text-[#6B7487]">?via=sarah</span>
                      </div>
                      <div className="mt-1 text-xs text-[#6B7487]">
                        Signature verified · idempotent event · clean fraud check
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-sm font-medium text-[#16A34A]">+$89.70</div>
                      <div className="mt-1 text-xs text-[#6B7487]">30% of $299.00</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm text-[#111827]">
                        <span className="font-medium">charge.refunded</span>
                        <span className="font-mono text-xs text-[#6B7487]">?via=elena</span>
                      </div>
                      <div className="mt-1 text-xs text-[#6B7487]">
                        33.3% partial refund · proportional clawback applied
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-sm font-medium text-[#DC2626]">−$30.00</div>
                      <div className="mt-1 text-xs text-[#6B7487]">$60.00 net due</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm text-[#111827]">
                        <span className="font-medium">self_referral_email</span>
                        <span className="font-mono text-xs text-[#6B7487]">?via=kyle</span>
                      </div>
                      <div className="mt-1 text-xs text-[#6B7487]">
                        Canonicalized +alias email match rejected before accrual
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-sm font-medium text-[#6B7487]">$0.00</div>
                      <div className="mt-1 text-xs text-[#DC2626]">Blocked</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Tracking Flow Preview */}
      <section id="flow" className="border-y border-[#111827]/8 bg-white py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-normal text-[#6B7487]">Interactive pipeline preview</p>
              <h2 className="mt-2 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#111827] sm:text-[32px]">
                Four deterministic steps from click to payout
              </h2>
            </div>
            <Link
              href="/dashboard?tab=simulator"
              className="inline-flex items-center gap-2 text-sm font-medium text-[#1E3A8A] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#172E6E]"
            >
              <span>Run live in webhook simulator</span>
              <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            </Link>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-5">
              {FLOW_STEPS.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === activeStep;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveStep(idx)}
                    className={`flex w-full items-center justify-between rounded-[10px] border p-4 text-left transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/30 ${
                      active
                        ? 'border-[#1E3A8A]/35 bg-[#ECEFF4]'
                        : 'border-[#111827]/8 bg-white hover:bg-[#F5F7FA]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] font-mono text-xs font-medium ${
                          active
                            ? 'bg-[#1E3A8A] text-white'
                            : 'border border-[#111827]/8 bg-[#F5F7FA] text-[#4B5565]'
                        }`}
                      >
                        {item.step}
                      </span>
                      <span className="text-sm font-medium text-[#111827]">{item.label}</span>
                    </div>
                    <span className="inline-flex items-center gap-2 font-mono text-xs text-[#6B7487]">
                      <Icon className="h-4 w-4 shrink-0 text-[#6B7487]" strokeWidth={1.5} />
                      <span>{item.meta}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col justify-between rounded-[12px] border border-[#111827]/8 bg-[#F5F7FA] p-6 lg:col-span-7">
              <div>
                <div className="flex items-center gap-2 font-mono text-xs text-[#6B7487]">
                  <span>Step {step.step}</span>
                  <span>·</span>
                  <span>{step.meta}</span>
                </div>
                <h3 className="mt-2 text-lg font-medium text-[#111827]">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#4B5565]">{step.desc}</p>

                <pre className="mt-5 overflow-x-auto rounded-[8px] bg-[#111827] p-4 font-mono text-xs leading-6 text-[#E5E7EB]">
                  <code>{step.code}</code>
                </pre>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-[#111827]/8 pt-4 text-xs text-[#6B7487]">
                <span>Select any step to inspect exact HTTP and ledger payloads</span>
                <button
                  type="button"
                  onClick={() => setActiveStep((prev) => (prev + 1) % FLOW_STEPS.length)}
                  className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-[#111827]/10 bg-white px-3 text-xs font-medium text-[#111827] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#ECEFF4]"
                >
                  <span>Next step</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#6B7487]" strokeWidth={1.5} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Affiliate Revenue & Savings Calculator */}
      <section id="calculator" className="mx-auto max-w-6xl px-6 py-24">
        <div className="max-w-2xl">
          <p className="text-xs font-normal text-[#6B7487]">Live savings calculator</p>
          <h2 className="mt-2 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#111827] sm:text-[32px]">
            Stop paying a tier penalty when affiliates perform
          </h2>
          <p className="mt-3 text-sm leading-6 text-[#4B5565]">
            Rewardful, Tolt, and FirstPromoter move you from $49/mo to $199/mo as affiliate MRR
            grows. Shair costs $0 self-hosted or a flat $29/mo on Cloud Pro at any volume.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="rounded-[12px] border border-[#111827]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] lg:col-span-5">
            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor="mrr-slider" className="text-sm font-medium text-[#111827]">
                  Affiliate-driven MRR
                </label>
                <span className="font-mono text-xl font-medium tabular-nums text-[#111827]">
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
                className="shair-slider mt-4 w-full"
              />
              <div className="mt-2 flex justify-between font-mono text-xs text-[#6B7487]">
                <span>$2k</span>
                <span>$15k</span>
                <span>$30k</span>
                <span>$60k</span>
              </div>
            </div>

            <div className="mt-8">
              <div className="flex items-baseline justify-between">
                <label htmlFor="rate-slider" className="text-sm font-medium text-[#111827]">
                  Partner commission rate
                </label>
                <span className="font-mono text-xl font-medium tabular-nums text-[#111827]">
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
                className="shair-slider mt-4 w-full"
              />
              <div className="mt-2 flex justify-between font-mono text-xs text-[#6B7487]">
                <span>10%</span>
                <span>20%</span>
                <span>30%</span>
                <span>40%</span>
              </div>
            </div>

            <div className="mt-8 divide-y divide-[#111827]/8 rounded-[8px] border border-[#111827]/8 bg-[#F5F7FA] px-4">
              <div className="flex items-center justify-between py-3 text-xs text-[#4B5565]">
                <span>Monthly partner commissions</span>
                <span className="font-mono font-medium tabular-nums text-[#111827]">
                  ${monthlyPartnerPayout.toLocaleString()}/mo
                </span>
              </div>
              <div className="flex items-center justify-between py-3 text-xs text-[#4B5565]">
                <span>Net founder revenue kept</span>
                <span className="font-mono font-medium tabular-nums text-[#111827]">
                  ${netFounderMrr.toLocaleString()}/mo
                </span>
              </div>
              <div className="flex items-center justify-between py-3 text-xs text-[#4B5565]">
                <span>Shair platform cut</span>
                <span className="font-mono font-medium tabular-nums text-[#16A34A]">
                  $0/mo (0%)
                </span>
              </div>
            </div>
          </div>

          {/* Swiss Border-Only Comparison Table */}
          <div className="rounded-[12px] border border-[#111827]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] lg:col-span-7">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-[8px] border border-[#111827]/8 bg-[#F5F7FA] p-4">
                <div className="text-xs text-[#6B7487]">Annual savings, self-hosted vs Tolt</div>
                <div className="mt-2 font-mono text-[28px] font-medium leading-none tabular-nums text-[#111827]">
                  ${annualSavingsSelfHostVsTolt.toLocaleString()}/yr
                </div>
                <div className="mt-2 text-xs text-[#4B5565]">
                  vs Rewardful: ${annualSavingsSelfHostVsRewardful.toLocaleString()}/yr saved
                </div>
              </div>

              <div className="rounded-[8px] border border-[#111827]/8 bg-[#F5F7FA] p-4">
                <div className="text-xs text-[#6B7487]">Annual savings, Cloud Pro vs Tolt</div>
                <div className="mt-2 font-mono text-[28px] font-medium leading-none tabular-nums text-[#111827]">
                  ${annualSavingsCloudVsTolt.toLocaleString()}/yr
                </div>
                <div className="mt-2 text-xs text-[#4B5565]">
                  Flat $29/mo with no MRR tier caps
                </div>
              </div>
            </div>

            <div className="mt-6 overflow-x-auto border-t border-[#111827]/8">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#111827]/8 text-xs font-normal text-[#6B7487]">
                  <tr>
                    <th className="py-3 pr-4 font-normal">Platform</th>
                    <th className="px-4 py-3 text-right font-normal">Monthly</th>
                    <th className="px-4 py-3 text-right font-normal">Annual</th>
                    <th className="py-3 pl-4 text-right font-normal">Self-hostable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111827]/8 font-mono text-xs tabular-nums">
                  <tr className="bg-[#ECEFF4]/50">
                    <td className="py-3 pr-4 font-sans text-sm font-medium text-[#111827]">
                      Shair Community
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-[#111827]">$0</td>
                    <td className="px-4 py-3 text-right font-medium text-[#111827]">$0</td>
                    <td className="py-3 pl-4 text-right font-sans text-xs text-[#111827]">
                      Yes (Docker)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-sm font-medium text-[#111827]">
                      Shair Cloud Pro
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-[#111827]">
                      ${shairCloudMonthly}
                    </td>
                    <td className="px-4 py-3 text-right text-[#111827]">
                      ${(shairCloudMonthly * 12).toLocaleString()}
                    </td>
                    <td className="py-3 pl-4 text-right font-sans text-xs text-[#4B5565]">
                      Managed / EE
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-sm text-[#4B5565]">Rewardful</td>
                    <td className="px-4 py-3 text-right text-[#4B5565]">${rewardfulMonthly}</td>
                    <td className="px-4 py-3 text-right text-[#4B5565]">
                      ${(rewardfulMonthly * 12).toLocaleString()}
                    </td>
                    <td className="py-3 pl-4 text-right font-sans text-xs text-[#6B7487]">No</td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-sm text-[#4B5565]">Tolt</td>
                    <td className="px-4 py-3 text-right text-[#4B5565]">${toltMonthly}</td>
                    <td className="px-4 py-3 text-right text-[#4B5565]">
                      ${(toltMonthly * 12).toLocaleString()}
                    </td>
                    <td className="py-3 pl-4 text-right font-sans text-xs text-[#6B7487]">No</td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-sm text-[#4B5565]">FirstPromoter</td>
                    <td className="px-4 py-3 text-right text-[#4B5565]">
                      ${firstPromoterMonthly}
                    </td>
                    <td className="px-4 py-3 text-right text-[#4B5565]">
                      ${(firstPromoterMonthly * 12).toLocaleString()}
                    </td>
                    <td className="py-3 pl-4 text-right font-sans text-xs text-[#6B7487]">No</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Core Guarantees */}
      <section className="border-t border-[#111827]/8 bg-white py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: CreditCard,
                title: 'Integer-cent precision',
                desc: 'BigInt half-up rounding in cents with proportional refund clawbacks and zero floating-point drift.',
              },
              {
                icon: Lock,
                title: 'HMAC and replay defense',
                desc: 'Constant-time stripe-signature verification, 5-minute timestamp tolerance, and atomic event deduplication.',
              },
              {
                icon: ShieldAlert,
                title: 'Built-in anti-fraud',
                desc: 'Blocks +alias self-referrals, flags same-company corporate domains, and catches IP click velocity spikes.',
              },
              {
                icon: Download,
                title: 'One-click payout CSV',
                desc: 'Settle affiliate payout batches atomically and export formula-safe CSVs for Wise, PayPal, and Stripe Connect.',
              },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-[12px] border border-[#111827]/8 bg-[#F5F7FA] p-5"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#111827]/8 bg-white">
                    <Icon className="h-4 w-4 text-[#4B5565]" strokeWidth={1.5} />
                  </div>
                  <h3 className="mt-4 text-sm font-medium text-[#111827]">{f.title}</h3>
                  <p className="mt-2 text-xs leading-5 text-[#4B5565]">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Open-Core Pricing */}
      <section id="pricing" className="mx-auto max-w-6xl px-6 py-24">
        <div className="max-w-2xl">
          <p className="text-xs font-normal text-[#6B7487]">Open-core pricing</p>
          <h2 className="mt-2 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#111827] sm:text-[32px]">
            Self-host for $0 or run managed for $29/mo
          </h2>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {/* Community */}
          <div className="flex flex-col justify-between rounded-[12px] border border-[#111827]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-8">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#111827]">Self-hosted community</span>
                <span className="font-mono text-xs text-[#6B7487]">AGPL-3.0</span>
              </div>
              <div className="mt-4 flex items-baseline gap-2">
                <span className="font-mono text-[32px] font-medium leading-none tabular-nums text-[#111827]">
                  $0
                </span>
                <span className="text-xs text-[#6B7487]">per month · 0% revenue cut</span>
              </div>
              <p className="mt-3 text-xs leading-5 text-[#4B5565]">
                Deploy with SQLite or PostgreSQL via Docker Compose in under a minute.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-[#4B5565]">
                {[
                  'Unlimited programs, affiliates, clicks, and conversions',
                  '2 KB first-party /shair.js attribution script',
                  'Stripe HMAC webhooks and proportional refund clawbacks',
                  'Self-referral, corporate domain, and IP spike anti-fraud',
                  'Partner portal (/portal) and public signup (/join)',
                  'Wise, PayPal, and Stripe CSV payout export',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#6B7487]"
                      strokeWidth={1.5}
                    />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <Link
              href="/dashboard"
              className="mt-8 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] border border-[#111827]/12 bg-[#ECEFF4] px-4 text-sm font-medium text-[#111827] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E2E6EE] active:scale-[0.98]"
            >
              <Code2 className="h-4 w-4 shrink-0 text-[#4B5565]" strokeWidth={1.5} />
              <span>Open local workspace</span>
            </Link>
          </div>

          {/* Cloud Pro */}
          <div className="flex flex-col justify-between rounded-[12px] border border-[#1E3A8A]/25 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-8">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#111827]">Shair Cloud Pro</span>
                <span className="font-mono text-xs text-[#1E3A8A]">0% revenue cut</span>
              </div>
              <div className="mt-4 flex items-baseline gap-2">
                <span className="font-mono text-[32px] font-medium leading-none tabular-nums text-[#111827]">
                  $29
                </span>
                <span className="text-xs text-[#6B7487]">per month flat · any MRR volume</span>
              </div>
              <p className="mt-3 text-xs leading-5 text-[#4B5565]">
                Managed PostgreSQL hosting plus commercial <code className="font-mono">ee/</code>{' '}
                modules for scaling SaaS teams.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-[#4B5565]">
                {[
                  'Everything in Self-hosted community',
                  'White-label partner portal without Shair footer',
                  'Custom partner domain (partners.yourapp.com)',
                  'Automated Stripe Connect and Wise payouts',
                  'Multi-program team roles for Owner and Finance',
                  'Managed backups, audit log, and priority support',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]"
                      strokeWidth={1.5}
                    />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <Link
              href="/dashboard?tab=install"
              className="mt-8 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-[#1E3A8A] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98]"
            >
              <span>Inspect Pro and self-host setup</span>
              <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#111827]/8 bg-white py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-xs text-[#6B7487] sm:flex-row">
          <div className="flex items-center gap-2">
            <ShairMark className="h-4 w-4 shrink-0" />
            <span className="font-medium text-[#111827]">Shair</span>
            <span>· Open-source Stripe affiliate engine · AGPL-3.0</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href="/dashboard"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#111827]"
            >
              Founder dashboard
            </Link>
            <Link
              href="/portal"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#111827]"
            >
              Partner portal
            </Link>
            <Link
              href="/join/pulseflow"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#111827]"
            >
              Join program
            </Link>
            <a
              href="/shair.js"
              className="font-mono transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#111827]"
            >
              /shair.js
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
