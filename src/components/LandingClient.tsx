'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Check, Code2, Cookie, CreditCard, Download, Lock, MousePointerClick, RefreshCcw, ShieldAlert, Webhook } from 'lucide-react';
import { ShairMark } from './PoweredByBadge';
import { BTN_PRIMARY, BTN_SECONDARY } from './ui';

const FLOW_STEPS = [
  {
    id: 'click', step: '01', label: 'Partner link click', meta: '?via=sarah', icon: MousePointerClick,
    title: 'Visitor lands via ?via=sarah',
    desc: 'The 2 KB first-party script validates the referral handle against strict alphanumeric rules to prevent cookie injection, then records the click.',
    code: `GET https://yourapp.com/?via=sarah\n-> <script src="https://shair.yourapp.com/shair.js" data-program="pulseflow">\n-> POST /api/track/click  { code: "sarah", visitorId: "vis_8k39a2" }\n<- 201 Created  { attributed: true, cookieWindowDays: 60 }`,
  },
  {
    id: 'cookie', step: '02', label: 'First-party cookie', meta: '60d SameSite=Lax', icon: Cookie,
    title: 'Ad-blocker resilient first-party attribution',
    desc: 'Shair writes a first-party cookie and exposes window.Shair.referral so your server passes attribution directly into Stripe Checkout.',
    code: `Set-Cookie: shair_ref=sarah; Path=/; Max-Age=5184000; SameSite=Lax\n\nconst session = await stripe.checkout.sessions.create({\n  client_reference_id: window.Shair.referral,\n  metadata: { shair_referral: window.Shair.referral },\n  mode: "subscription",\n  line_items: [{ price: "price_pro_monthly", quantity: 1 }],\n});`,
  },
  {
    id: 'webhook', step: '03', label: 'Stripe webhook', meta: 'HMAC-SHA256', icon: Webhook,
    title: 'Verified, idempotent integer-cent commission',
    desc: 'Shair verifies stripe-signature with constant-time HMAC, enforces a 5-minute replay window, deduplicates event IDs, and runs self-referral checks.',
    code: `POST /api/webhooks/stripe  (stripe-signature: t=1796298800,v1=9f4a2e...8c11)\nevent: invoice.paid  (evt_1Qx92... | amount_paid: 19900 cents)\n-> Fraud check: clean (distinct email, domain, IP)\n-> Math (BigInt): (19900n * 3000n + 5000n) / 10000n = 5970 cents ($59.70)\n<- 200 OK  { status: "processed", commissionCents: 5970 }`,
  },
  {
    id: 'clawback', step: '04', label: 'Clawback and payout', meta: 'Proportional math', icon: RefreshCcw,
    title: 'Refunds reverse commissions to the cent',
    desc: 'When a customer refunds part of a charge or voids an invoice, Shair proportionally reduces pending commissions with zero rounding drift and exports payout CSVs.',
    code: `POST /api/webhooks/stripe  (event: charge.refunded · 9950 / 19900 = 50%)\n-> Proportional clawback: -2985 cents (-$29.85)\n-> Net payable to @sarah:  2985 cents ($29.85)\n-> CSV Export: Wise, PayPal, and Stripe Connect ready`,
  },
] as const;

const LEDGER_ROWS = [
  ['invoice.paid', '?via=sarah', 'Signature verified · idempotent event · clean fraud check', '+$89.70', '30% of $299.00', 'text-[#16A34A]', 'text-[#6B7487]'],
  ['charge.refunded', '?via=elena', '33.3% partial refund · proportional clawback applied', '−$30.00', '$60.00 net due', 'text-[#DC2626]', 'text-[#6B7487]'],
  ['self_referral_email', '?via=kyle', 'Canonicalized +alias email match rejected before accrual', '$0.00', 'Blocked', 'text-[#6B7487]', 'text-[#DC2626]'],
] as const;

const GUARANTEES = [
  [CreditCard, 'Integer-cent precision', 'BigInt half-up rounding in cents with proportional refund clawbacks and zero floating-point drift.'],
  [Lock, 'HMAC and replay defense', 'Constant-time stripe-signature verification, 5-minute timestamp tolerance, and atomic event deduplication.'],
  [ShieldAlert, 'Built-in anti-fraud', 'Blocks +alias self-referrals, flags same-company corporate domains, and catches IP click velocity spikes.'],
  [Download, 'One-click payout CSV', 'Settle affiliate payout batches atomically and export formula-safe CSVs for Wise, PayPal, and Stripe Connect.'],
] as const;

const PLANS = [
  {
    name: 'Self-hosted community', tag: 'AGPL-3.0', price: '$0', unit: 'per month · 0% revenue cut', pro: false,
    desc: 'Deploy with SQLite or PostgreSQL via Docker Compose in under a minute.',
    ctaHref: '/dashboard', ctaLabel: 'Open local workspace',
    features: [
      'Unlimited programs, affiliates, clicks, and conversions',
      '2 KB first-party /shair.js attribution script',
      'Stripe HMAC webhooks and proportional refund clawbacks',
      'Self-referral, corporate domain, and IP spike anti-fraud',
      'Partner portal (/portal) and public signup (/join)',
      'Wise, PayPal, and Stripe CSV payout export',
    ],
  },
  {
    name: 'Shair Cloud Pro', tag: '0% revenue cut', price: '$29', unit: 'per month flat · any MRR volume', pro: true,
    desc: 'Managed PostgreSQL hosting plus commercial ee/ modules for scaling SaaS teams.',
    ctaHref: '/dashboard?tab=install', ctaLabel: 'Inspect Pro and self-host setup',
    features: [
      'Everything in Self-hosted community',
      'White-label partner portal without Shair footer',
      'Custom partner domain (partners.yourapp.com)',
      'Automated Stripe Connect and Wise payouts',
      'Multi-program team roles for Owner and Finance',
      'Managed backups, audit log, and priority support',
    ],
  },
];

const tier = (mrr: number, t1: number, t2: number, high: number) => (mrr <= t1 ? 49 : mrr <= t2 ? 99 : high);

export function LandingClient() {
  const [activeStep, setActiveStep] = useState(0);
  const [affiliateMrr, setAffiliateMrr] = useState(18000);
  const [commissionRate, setCommissionRate] = useState(30);

  const rewardful = tier(affiliateMrr, 7500, 15000, 149);
  const tolt = tier(affiliateMrr, 10000, 25000, 199);
  const firstPromoter = tier(affiliateMrr, 5000, 15000, 149);
  const shairCloud = 29;
  const monthlyPayout = Math.round((affiliateMrr * commissionRate) / 100);
  const step = FLOW_STEPS[activeStep];

  const competitors = [
    { name: 'Shair Community', monthly: 0, host: 'Yes (Docker)', highlight: true },
    { name: 'Shair Cloud Pro', monthly: shairCloud, host: 'Managed / EE', strong: true },
    { name: 'Rewardful', monthly: rewardful, host: 'No' },
    { name: 'Tolt', monthly: tolt, host: 'No' },
    { name: 'FirstPromoter', monthly: firstPromoter, host: 'No' },
  ];

  return (
    <div className="min-h-dvh bg-[#F5F7FA] text-[#111827]">
      <header className="sticky top-0 z-30 border-b border-[#111827]/8 bg-[#F5F7FA]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            <ShairMark className="h-6 w-6" />
            <span className="text-base font-medium leading-none text-[#111827]">Shair</span>
          </Link>
          <nav className="hidden items-center gap-8 text-sm text-[#4B5565] md:flex">
            <a href="#flow" className="transition-colors duration-150 hover:text-[#111827]">How it works</a>
            <a href="#calculator" className="transition-colors duration-150 hover:text-[#111827]">Savings</a>
            <a href="#pricing" className="transition-colors duration-150 hover:text-[#111827]">Pricing</a>
            <Link href="/join/pulseflow" className="transition-colors duration-150 hover:text-[#111827]">Join demo</Link>
          </nav>
          <div className="flex shrink-0 items-center gap-4 sm:gap-6">
            <Link href="/portal" className="text-sm text-[#4B5565] transition-colors duration-150 hover:text-[#111827]">Partner portal</Link>
            <Link href="/dashboard" className={`${BTN_PRIMARY} h-[34px] px-4 text-sm`}>Dashboard</Link>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden bg-[#F5F7FA]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[500px] lg:left-auto lg:right-0 lg:h-[540px] lg:w-[84%] lg:max-w-[1260px]" aria-hidden="true">
          <picture>
            <source srcSet="/images/hero-scene.webp" type="image/webp" />
            <img src="/images/hero-scene.jpg" alt="Matte silver SaaS payment card splitting via two arched metal conduits into two alpine-cobalt partner payout cards" width={1376} height={768} fetchPriority="high" className="h-full w-full object-cover object-[72%_54%] opacity-15 lg:opacity-100" />
          </picture>
          <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, #F5F7FA 0%, #F5F7FA 16%, rgba(245,247,250,0.82) 30%, rgba(245,247,250,0) 45%, rgba(245,247,250,0) 95%, #F5F7FA 100%)' }} />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #F5F7FA 0%, rgba(245,247,250,0) 14%, rgba(245,247,250,0) 74%, rgba(245,247,250,0.88) 90%, #F5F7FA 100%)' }} />
        </div>

        <div className="relative z-10 mx-auto max-w-6xl px-4 pt-16 pb-12 sm:px-6 sm:pt-24 lg:pb-16">
          <div className="max-w-[640px] shair-enter">
            <h1 className="text-[38px] font-medium leading-[1.04] tracking-[-0.03em] text-[#111827] sm:text-[56px] lg:text-[60px]">
              Stripe affiliate tracking without the MRR tax
            </h1>
            <p className="mt-6 max-w-[34rem] text-base leading-7 text-[#4B5565] sm:text-lg">
              First-party 2 KB attribution script, verified Stripe webhooks, exact integer-cent commission math, automatic refund clawbacks, and a live partner ledger
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/dashboard" className={`${BTN_PRIMARY} h-11 px-5 text-sm`}>
                <span>Open founder dashboard</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              </Link>
              <Link href="/portal" className="inline-flex h-11 items-center justify-center rounded-[8px] border border-[#111827]/10 bg-[#ECEFF4] px-5 text-sm font-medium text-[#111827] transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#111827]/16 hover:bg-[#E2E6EE] active:scale-[0.98]">
                Inspect partner portal
              </Link>
            </div>
          </div>
        </div>

        <div className="relative z-10 mx-auto max-w-6xl px-4 pb-20 sm:px-6 shair-enter-delay-1">
          <div className="overflow-hidden rounded-[16px] border border-[#111827]/8 bg-white shadow-[0_8px_24px_rgba(17,24,39,0.06)]">
            <div className="grid lg:grid-cols-12">
              <div className="flex min-w-0 flex-col justify-between border-b border-[#111827]/8 bg-[#ECEFF4]/45 p-6 lg:col-span-5 lg:border-b-0 lg:border-r">
                <div>
                  <div className="flex items-center justify-between text-xs text-[#6B7487]">
                    <span>First-party install</span><span className="font-mono">shair.js · 2 KB</span>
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
                  <a href="/shair.js" className="font-mono text-[#111827] transition-colors duration-150 hover:text-[#1E3A8A]">/shair.js</a>
                </div>
              </div>

              <div className="min-w-0 p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111827]/8 pb-4">
                  <span className="text-sm font-medium text-[#111827]">Stripe commission ledger</span>
                  <span className="font-mono text-xs text-[#6B7487]">BigInt integer cents · HMAC-SHA256</span>
                </div>
                <div className="divide-y divide-[#111827]/8">
                  {LEDGER_ROWS.map(([evt, via, sub, amt, meta, amtCls, metaCls]) => (
                    <div key={evt} className="flex items-center justify-between gap-4 py-4 last:pb-0">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm text-[#111827]">
                          <span className="font-medium">{evt}</span>
                          <span className="font-mono text-xs text-[#6B7487]">{via}</span>
                        </div>
                        <div className="mt-1 text-xs text-[#6B7487]">{sub}</div>
                      </div>
                      <div className="shrink-0 text-right font-mono tabular-nums">
                        <div className={`text-sm font-medium ${amtCls}`}>{amt}</div>
                        <div className={`mt-1 text-xs ${metaCls}`}>{meta}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="flow" className="border-y border-[#111827]/8 bg-white py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-xs text-[#6B7487]">Interactive pipeline preview</p>
              <h2 className="mt-2 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#111827] sm:text-[32px]">
                Four deterministic steps from click to payout
              </h2>
            </div>
            <Link href="/dashboard?tab=simulator" className="inline-flex items-center gap-2 text-sm font-medium text-[#1E3A8A] transition-colors duration-150 hover:text-[#172E6E]">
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
                    className={`flex w-full items-center justify-between gap-3 rounded-[10px] border p-4 text-left transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.99] ${active ? 'border-[#1E3A8A]/35 bg-[#ECEFF4]' : 'border-[#111827]/8 bg-white hover:bg-[#F5F7FA]'}`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] font-mono text-xs font-medium ${active ? 'bg-[#1E3A8A] text-white' : 'border border-[#111827]/8 bg-[#F5F7FA] text-[#4B5565]'}`}>
                        {item.step}
                      </span>
                      <span className="truncate text-sm font-medium text-[#111827]">{item.label}</span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-2 font-mono text-xs text-[#6B7487]">
                      <Icon className="h-4 w-4 shrink-0 text-[#6B7487]" strokeWidth={1.5} />
                      <span className="hidden sm:inline">{item.meta}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex min-h-[300px] min-w-0 flex-col justify-between rounded-[12px] border border-[#111827]/8 bg-[#F5F7FA] p-6 lg:col-span-7">
              <div className="min-w-0">
                <div className="font-mono text-xs text-[#6B7487]">Step {step.step} · {step.meta}</div>
                <h3 className="mt-2 text-lg font-medium text-[#111827]">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#4B5565]">{step.desc}</p>
                <pre className="mt-5 overflow-x-auto rounded-[8px] bg-[#111827] p-4 font-mono text-xs leading-6 text-[#E5E7EB]">
                  <code>{step.code}</code>
                </pre>
              </div>
              <div className="mt-6 flex items-center justify-between gap-3 border-t border-[#111827]/8 pt-4 text-xs text-[#6B7487]">
                <span className="truncate">Select any step to inspect exact HTTP and ledger payloads</span>
                <button type="button" onClick={() => setActiveStep((p) => (p + 1) % FLOW_STEPS.length)} className={`${BTN_SECONDARY} h-8 shrink-0 px-3 text-xs`}>
                  <span>Next step</span><ArrowRight className="h-4 w-4 shrink-0 text-[#6B7487]" strokeWidth={1.5} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="calculator" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs text-[#6B7487]">Live savings calculator</p>
          <h2 className="mt-2 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#111827] sm:text-[32px]">
            Stop paying a tier penalty when affiliates perform
          </h2>
          <p className="mt-3 text-sm leading-6 text-[#4B5565]">
            Rewardful, Tolt, and FirstPromoter move you from $49/mo to $199/mo as affiliate MRR grows. Shair costs $0 self-hosted or a flat $29/mo on Cloud Pro at any volume.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <div className="rounded-[12px] border border-[#111827]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] lg:col-span-5">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="mrr-slider" className="text-sm font-medium text-[#111827]">Affiliate-driven MRR</label>
                <span className="font-mono text-xl font-medium tabular-nums text-[#111827]">${affiliateMrr.toLocaleString()}/mo</span>
              </div>
              <input id="mrr-slider" type="range" min={2000} max={60000} step={1000} value={affiliateMrr} onChange={(e) => setAffiliateMrr(Number(e.target.value))} className="shair-slider mt-4 w-full" />
              <div className="mt-2 flex justify-between font-mono text-xs text-[#6B7487]"><span>$2k</span><span>$15k</span><span>$30k</span><span>$60k</span></div>
            </div>

            <div className="mt-8">
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="rate-slider" className="text-sm font-medium text-[#111827]">Partner commission rate</label>
                <span className="font-mono text-xl font-medium tabular-nums text-[#111827]">{commissionRate}%</span>
              </div>
              <input id="rate-slider" type="range" min={10} max={40} step={5} value={commissionRate} onChange={(e) => setCommissionRate(Number(e.target.value))} className="shair-slider mt-4 w-full" />
              <div className="mt-2 flex justify-between font-mono text-xs text-[#6B7487]"><span>10%</span><span>20%</span><span>30%</span><span>40%</span></div>
            </div>

            <div className="mt-8 divide-y divide-[#111827]/8 rounded-[8px] border border-[#111827]/8 bg-[#F5F7FA] px-4">
              {[
                ['Monthly partner commissions', `$${monthlyPayout.toLocaleString()}/mo`, 'text-[#111827]'],
                ['Net founder revenue kept', `$${(affiliateMrr - monthlyPayout).toLocaleString()}/mo`, 'text-[#111827]'],
                ['Shair platform cut', '$0/mo (0%)', 'text-[#16A34A]'],
              ].map(([l, v, cls]) => (
                <div key={l} className="flex items-center justify-between py-3 text-xs text-[#4B5565]">
                  <span>{l}</span><span className={`font-mono font-medium tabular-nums ${cls}`}>{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[12px] border border-[#111827]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] lg:col-span-7">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-[8px] border border-[#111827]/8 bg-[#F5F7FA] p-4">
                <div className="text-xs text-[#6B7487]">Annual savings, self-hosted vs Tolt</div>
                <div className="mt-2 font-mono text-[28px] font-medium leading-none tabular-nums text-[#111827]">${(tolt * 12).toLocaleString()}/yr</div>
                <div className="mt-2 text-xs tabular-nums text-[#4B5565]">vs Rewardful: ${(rewardful * 12).toLocaleString()}/yr saved</div>
              </div>
              <div className="rounded-[8px] border border-[#111827]/8 bg-[#F5F7FA] p-4">
                <div className="text-xs text-[#6B7487]">Annual savings, Cloud Pro vs Tolt</div>
                <div className="mt-2 font-mono text-[28px] font-medium leading-none tabular-nums text-[#111827]">${((tolt - shairCloud) * 12).toLocaleString()}/yr</div>
                <div className="mt-2 text-xs text-[#4B5565]">Flat $29/mo with no MRR tier caps</div>
              </div>
            </div>

            <div className="mt-6 overflow-x-auto border-t border-[#111827]/8">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#111827]/8 text-xs text-[#6B7487]">
                  <tr>
                    <th className="py-3 pr-4 font-normal">Platform</th>
                    <th className="px-4 py-3 text-right font-normal">Monthly</th>
                    <th className="px-4 py-3 text-right font-normal">Annual</th>
                    <th className="py-3 pl-4 text-right font-normal">Self-hostable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111827]/8 font-mono text-xs tabular-nums">
                  {competitors.map((c) => (
                    <tr key={c.name} className={c.highlight ? 'bg-[#ECEFF4]/50' : ''}>
                      <td className={`py-3 pr-4 font-sans text-sm ${c.highlight || c.strong ? 'font-medium text-[#111827]' : 'text-[#4B5565]'}`}>{c.name}</td>
                      <td className={`px-4 py-3 text-right ${c.highlight || c.strong ? 'font-medium text-[#111827]' : 'text-[#4B5565]'}`}>${c.monthly}</td>
                      <td className={`px-4 py-3 text-right ${c.highlight ? 'font-medium text-[#111827]' : c.strong ? 'text-[#111827]' : 'text-[#4B5565]'}`}>${(c.monthly * 12).toLocaleString()}</td>
                      <td className={`py-3 pl-4 text-right font-sans text-xs ${c.highlight ? 'text-[#111827]' : c.strong ? 'text-[#4B5565]' : 'text-[#6B7487]'}`}>{c.host}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-[#111827]/8 bg-white py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {GUARANTEES.map(([Icon, title, desc]) => (
              <div key={title} className="rounded-[12px] border border-[#111827]/8 bg-[#F5F7FA] p-5">
                <div className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#111827]/8 bg-white">
                  <Icon className="h-4 w-4 text-[#4B5565]" strokeWidth={1.5} />
                </div>
                <h3 className="mt-4 text-sm font-medium text-[#111827]">{title}</h3>
                <p className="mt-2 text-xs leading-5 text-[#4B5565]">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs text-[#6B7487]">Open-core pricing</p>
          <h2 className="mt-2 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#111827] sm:text-[32px]">
            Self-host for $0 or run managed for $29/mo
          </h2>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {PLANS.map((plan) => (
            <div key={plan.name} className={`flex flex-col justify-between rounded-[12px] border bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-8 ${plan.pro ? 'border-[#1E3A8A]/25' : 'border-[#111827]/8'}`}>
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[#111827]">{plan.name}</span>
                  <span className={`font-mono text-xs ${plan.pro ? 'text-[#1E3A8A]' : 'text-[#6B7487]'}`}>{plan.tag}</span>
                </div>
                <div className="mt-4 flex items-baseline gap-2">
                  <span className="font-mono text-[32px] font-medium leading-none tabular-nums text-[#111827]">{plan.price}</span>
                  <span className="text-xs text-[#6B7487]">{plan.unit}</span>
                </div>
                <p className="mt-3 text-xs leading-5 text-[#4B5565]">{plan.desc}</p>
                <ul className="mt-6 space-y-3 text-sm text-[#4B5565]">
                  {plan.features.map((line) => (
                    <li key={line} className="flex items-start gap-2">
                      <Check className={`mt-0.5 h-4 w-4 shrink-0 ${plan.pro ? 'text-[#1E3A8A]' : 'text-[#6B7487]'}`} strokeWidth={1.5} />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={plan.ctaHref}
                className={plan.pro ? `${BTN_PRIMARY} mt-8 h-11 w-full px-4 text-sm` : 'mt-8 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] border border-[#111827]/12 bg-[#ECEFF4] px-4 text-sm font-medium text-[#111827] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E2E6EE] active:scale-[0.98]'}
              >
                {!plan.pro && <Code2 className="h-4 w-4 shrink-0 text-[#4B5565]" strokeWidth={1.5} />}
                <span>{plan.ctaLabel}</span>
                {plan.pro && <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-[#111827]/8 bg-white py-10 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-[#6B7487] sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <ShairMark className="h-4 w-4" />
            <span className="font-medium text-[#111827]">Shair</span>
            <span>· Open-source Stripe affiliate engine · AGPL-3.0</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/dashboard" className="transition-colors duration-150 hover:text-[#111827]">Founder dashboard</Link>
            <Link href="/portal" className="transition-colors duration-150 hover:text-[#111827]">Partner portal</Link>
            <Link href="/join/pulseflow" className="transition-colors duration-150 hover:text-[#111827]">Join program</Link>
            <a href="/shair.js" className="font-mono transition-colors duration-150 hover:text-[#111827]">/shair.js</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
