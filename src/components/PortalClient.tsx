'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Lock,
  LogOut,
  MousePointerClick,
  ShieldAlert,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { formatBps, formatCurrencyCents, formatPercent, formatShortDate } from '@/lib/format';
import { PoweredByBadge, ShairMark } from './PoweredByBadge';

interface PortalPayload {
  affiliate: {
    id: string;
    code: string;
    name: string;
    email: string;
    payout_method: string;
    payout_details: string;
    status: string;
    created_at: string;
  };
  program: {
    id: string;
    slug: string;
    name: string;
    product_url: string;
    commission_type: 'percentage' | 'fixed';
    commission_bps: number;
    fixed_commission_cents: number;
    recurring_months: number | null;
    cookie_window_days: number;
    min_payout_cents: number;
  };
  referralUrl: string;
  metrics: {
    clicks: number;
    signups: number;
    conversions: number;
    conversionRate: number;
    pendingCents: number;
    approvedCents: number;
    paidCents: number;
    totalEarnedCents: number;
    drivenRevenueCents: number;
  };
  commissions: Array<{
    id: string;
    stripe_invoice_id: string | null;
    currency: string;
    gross_amount_cents: number;
    commission_cents: number;
    clawed_back_cents: number;
    refunded_gross_cents: number;
    status: string;
    created_at: string;
  }>;
  payouts: Array<{
    id: string;
    amount_cents: number;
    currency: string;
    method: string;
    reference_note: string;
    status: string;
    paid_at: string;
  }>;
  enterprise: {
    removePoweredByBadge: boolean;
  };
}

const DEMO_PARTNERS = [
  { code: 'sarah', name: 'Sarah Chen', email: 'sarah@buildwithsarah.dev', tag: 'Top Earner' },
  { code: 'marcus', name: 'Marcus Rivera', email: 'marcus@saasweekly.io', tag: 'Stripe Connect' },
  { code: 'elena', name: 'Elena Rostova', email: 'elena@indiecraft.co', tag: 'Partial Refund Demo' },
];

const STATUS_STYLE: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  paid: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  flagged: 'bg-amber-100 text-amber-900 border-amber-300',
  reversed: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function PortalClient({ targetCode }: { targetCode?: string }) {
  const [checked, setChecked] = useState(false);
  const [demoMode, setDemoMode] = useState(true);
  const [activeCode, setActiveCode] = useState<string | null>(targetCode || null);
  const [portal, setPortal] = useState<PortalPayload | null>(null);
  const [forbiddenMsg, setForbiddenMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Login form state
  const [codeInput, setCodeInput] = useState(targetCode || 'sarah');
  const [emailInput, setEmailInput] = useState('');
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [copied, setCopied] = useState(false);

  const fetchPortal = useCallback(async (code: string) => {
    setForbiddenMsg(null);
    setErrorMsg(null);
    const res = await fetch(`/api/portal/${encodeURIComponent(code)}`, {
      cache: 'no-store',
    });
    if (res.status === 403) {
      const json = await res.json();
      setPortal(null);
      setForbiddenMsg(json.error || 'Access restricted for this partner account.');
      return;
    }
    if (res.status === 401) {
      setPortal(null);
      return;
    }
    if (!res.ok) {
      const json = await res.json();
      setErrorMsg(json.error || 'Could not load partner portal.');
      setPortal(null);
      return;
    }
    const data = (await res.json()) as PortalPayload;
    setPortal(data);
    setActiveCode(data.affiliate.code);
  }, []);

  useEffect(() => {
    fetch('/api/auth/partner', { cache: 'no-store' })
      .then((r) => r.json())
      .then(async (session: { authenticated: boolean; partner: { code: string } | null; demoMode: boolean }) => {
        setDemoMode(session.demoMode);
        const codeToLoad = targetCode || session.partner?.code || null;
        if (codeToLoad) {
          setActiveCode(codeToLoad);
          await fetchPortal(codeToLoad);
        }
        setChecked(true);
      })
      .catch(() => setChecked(true));
  }, [fetchPortal, targetCode]);

  async function handlePartnerSignIn(opts: { code: string; email?: string; accessKey?: string; demo?: boolean }) {
    setErrorMsg(null);
    setForbiddenMsg(null);
    const res = await fetch('/api/auth/partner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error || 'Sign-in failed.');
      return;
    }
    setActiveCode(json.code);
    await fetchPortal(targetCode || json.code);
  }

  async function handleSignOut() {
    await fetch('/api/auth/partner', { method: 'DELETE' });
    setPortal(null);
    setForbiddenMsg(null);
    if (!targetCode) setActiveCode(null);
  }

  async function handleCopyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in non-secure contexts
    }
  }

  if (!checked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] text-sm text-[#71717A]">
        Loading partner portal…
      </div>
    );
  }

  // Strict Partner Isolation Screen (403 Forbidden)
  if (forbiddenMsg) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F6] px-6 py-12">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-8 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="mt-4 font-serif text-2xl text-[#121417]">
            Partner Access Restricted
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#4B5563]">{forbiddenMsg}</p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-xl bg-[#121417] px-4 py-2 text-xs font-semibold text-white hover:bg-[#23272F]"
            >
              Switch Partner Account
            </button>
            <Link
              href="/portal"
              className="rounded-xl border border-[#E5E2DC] bg-white px-4 py-2 text-xs font-semibold text-[#121417] hover:border-[#121417]"
            >
              Go to My Portal
            </Link>
          </div>
        </div>
        <PoweredByBadge />
      </div>
    );
  }

  // Unauthenticated Partner Sign-In View
  if (!portal) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F6] px-6 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[#E5E2DC] bg-white p-8 shadow-[0_12px_30px_rgba(18,20,23,0.06)]">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2">
              <ShairMark className="h-6 w-6" />
              <span className="text-base font-semibold text-[#121417]">Shair</span>
            </Link>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-800 border border-emerald-200">
              Partner Portal
            </span>
          </div>

          <h1 className="mt-5 font-serif text-3xl text-[#121417]">
            Sign in to your affiliate portal
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563]">
            Access your <code className="font-mono">?via=</code> link, live click &amp;
            conversion funnel, pending commissions, and payout receipts.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handlePartnerSignIn({
                code: codeInput,
                email: emailInput || undefined,
                accessKey: accessKeyInput || undefined,
              });
            }}
            className="mt-6 space-y-3.5 text-xs"
          >
            <div>
              <label className="font-semibold text-[#4B5563]">Partner Handle (?via=)</label>
              <input
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="e.g. sarah"
                className="mt-1 w-full rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="font-semibold text-[#4B5563]">Partner Email</label>
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="sarah@buildwithsarah.dev"
                className="mt-1 w-full rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="font-semibold text-[#4B5563]">
                Or Portal Access Key <span className="font-normal text-[#71717A]">(optional)</span>
              </label>
              <input
                type="password"
                value={accessKeyInput}
                onChange={(e) => setAccessKeyInput(e.target.value)}
                placeholder="shair_pk_..."
                className="mt-1 w-full rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#121417] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#23272F]"
            >
              <Lock className="h-4 w-4" />
              Open My Earnings
            </button>
          </form>

          {demoMode && (
            <div className="mt-6 border-t border-[#E5E2DC] pt-5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#71717A]">
                Instant Demo Partner Login
              </div>
              <div className="mt-2.5 space-y-2">
                {DEMO_PARTNERS.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => handlePartnerSignIn({ code: p.code, demo: true })}
                    className="flex w-full items-center justify-between rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] px-3.5 py-2.5 text-left transition hover:border-emerald-600 hover:bg-emerald-50/40"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#121417]">
                        {p.name}{' '}
                        <span className="font-mono font-normal text-[#4B5563]">
                          (?via={p.code})
                        </span>
                      </div>
                      <div className="text-[11px] text-[#71717A]">{p.email}</div>
                    </div>
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-800 border border-[#E5E2DC]">
                      {p.tag}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between text-xs text-[#71717A]">
            <Link href="/join/pulseflow" className="font-medium text-emerald-700 hover:underline">
              New partner? Join program →
            </Link>
            <Link href="/dashboard" className="hover:text-[#121417]">
              Founder Console
            </Link>
          </div>
        </div>
        <PoweredByBadge />
      </div>
    );
  }

  // Authenticated Partner Earnings Dashboard
  const { affiliate, program, metrics, commissions, payouts, enterprise } = portal;
  const termSummary =
    program.commission_type === 'percentage'
      ? `${formatBps(program.commission_bps)} recurring${program.recurring_months ? ` (${program.recurring_months} mo)` : ' (lifetime)'}`
      : `${formatCurrencyCents(program.fixed_commission_cents)} fixed bounty`;

  return (
    <div className="min-h-screen bg-[#FAF9F6] pb-14 text-[#121417]">
      {/* Header */}
      <header className="border-b border-[#E5E2DC] bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <ShairMark className="h-6 w-6" />
              <span className="text-base font-semibold tracking-tight">{program.name}</span>
            </Link>
            <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-800 sm:inline-block">
              Partner Portal
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span className="hidden text-[#4B5563] sm:inline">
              Signed in as <strong className="text-[#121417]">{affiliate.name}</strong> (
              <span className="font-mono">@{affiliate.code}</span>)
            </span>
            <Link
              href="/join/pulseflow"
              className="hidden rounded-lg border border-[#E5E2DC] px-2.5 py-1.5 font-medium text-[#4B5563] hover:border-[#121417] hover:text-[#121417] md:inline-flex"
            >
              Invite Page
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 font-medium text-[#4B5563] hover:border-rose-300 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 pt-8">
        {/* Partner Hero Banner + Referral Link Copy Bar */}
        <section className="rounded-2xl border border-[#E5E2DC] bg-white p-6 shadow-[0_2px_10px_rgba(18,20,23,0.03)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-serif text-3xl text-[#121417]">
                  Welcome back, {affiliate.name.split(' ')[0]}
                </h1>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                    STATUS_STYLE[affiliate.status] || 'bg-zinc-100 text-zinc-700'
                  }`}
                >
                  {affiliate.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#4B5563]">
                Terms: <strong className="text-[#121417]">{termSummary}</strong> ·{' '}
                {program.cookie_window_days}-day first-party cookie · Min payout{' '}
                {formatCurrencyCents(program.min_payout_cents)} via{' '}
                <span className="capitalize">{affiliate.payout_method.replace('_', ' ')}</span>
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-right">
              <div className="text-[11px] font-medium text-emerald-900">Lifetime Earned</div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-emerald-700">
                {formatCurrencyCents(metrics.totalEarnedCents)}
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2.5 rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 rounded-md bg-white px-2 py-1 font-mono text-[11px] font-semibold text-emerald-700 border border-[#E5E2DC]">
                YOUR LINK
              </span>
              <span className="truncate font-mono text-sm font-medium text-[#121417]">
                {portal.referralUrl}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopyLink(portal.referralUrl)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Referral Link
                  </>
                )}
              </button>
              <a
                href={portal.referralUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#D8D4CC] bg-white px-3 py-2 text-xs font-medium text-[#4B5563] hover:border-[#121417] hover:text-[#121417]"
              >
                Test
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </section>

        {/* Partner KPI Grid */}
        <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E5E2DC] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#71717A]">
              <span>Verified Clicks</span>
              <MousePointerClick className="h-4 w-4 text-[#71717A]" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#121417]">
              {metrics.clicks}
            </div>
            <div className="mt-1 text-[11px] text-[#71717A]">
              {program.cookie_window_days}-day attribution window
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E2DC] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#71717A]">
              <span>Signups &amp; Conv. Rate</span>
              <UserPlus className="h-4 w-4 text-[#71717A]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[#121417]">
                {metrics.conversions}
              </span>
              <span className="font-mono text-xs font-semibold text-emerald-700">
                ({formatPercent(metrics.conversionRate)})
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[#71717A]">
              {metrics.signups} referred customers · {formatCurrencyCents(metrics.drivenRevenueCents)} sales
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E2DC] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#71717A]">
              <span>Pending / Approved</span>
              <TrendingUp className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-700">
              {formatCurrencyCents(metrics.pendingCents + metrics.approvedCents)}
            </div>
            <div className="mt-1 text-[11px] text-[#71717A]">
              {formatCurrencyCents(metrics.approvedCents)} approved ·{' '}
              {formatCurrencyCents(metrics.pendingCents)} pending
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E2DC] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#71717A]">
              <span>Paid Out</span>
              <Wallet className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
              {formatCurrencyCents(metrics.paidCents)}
            </div>
            <div className="mt-1 text-[11px] text-[#71717A]">
              {payouts.length} completed transfer{payouts.length === 1 ? '' : 's'}
            </div>
          </div>
        </section>

        {/* Commissions & Payout History */}
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <section className="overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white lg:col-span-7">
            <div className="border-b border-[#E5E2DC] px-5 py-4">
              <h2 className="text-sm font-semibold text-[#121417]">Commission Activity</h2>
              <p className="text-xs text-[#71717A]">
                Real-time Stripe invoice commissions and automatic refund adjustments
              </p>
            </div>

            {commissions.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[#71717A]">
                No commissions yet. Share your referral link to start earning!
              </div>
            ) : (
              <div className="divide-y divide-[#E5E2DC]">
                {commissions.map((c) => {
                  const net = c.commission_cents - c.clawed_back_cents;
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between px-5 py-3.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-[#121417]">
                            {c.stripe_invoice_id || c.id}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                              STATUS_STYLE[c.status] || 'bg-zinc-100 text-zinc-700'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#71717A]">
                          Sale {formatCurrencyCents(c.gross_amount_cents, c.currency)}
                          {c.clawed_back_cents > 0 && (
                            <span className="ml-1.5 text-rose-600">
                              (−{formatCurrencyCents(c.clawed_back_cents, c.currency)} refund adj.)
                            </span>
                          )}{' '}
                          · {formatShortDate(c.created_at)}
                        </div>
                      </div>
                      <div className="text-right font-mono text-sm font-semibold tabular-nums text-emerald-700">
                        +{formatCurrencyCents(net, c.currency)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white lg:col-span-5">
            <div className="border-b border-[#E5E2DC] px-5 py-4">
              <h2 className="text-sm font-semibold text-[#121417]">Payout History</h2>
              <p className="text-xs text-[#71717A]">
                Destination: {affiliate.payout_details || affiliate.email}
              </p>
            </div>

            {payouts.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[#71717A]">
                No payouts settled yet. Payouts unlock once you reach{' '}
                {formatCurrencyCents(program.min_payout_cents)}.
              </div>
            ) : (
              <div className="divide-y divide-[#E5E2DC]">
                {payouts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-5 py-3.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold capitalize text-[#121417]">
                        {p.method.replace('_', ' ')} Transfer
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#71717A]">
                        {p.reference_note} · {formatShortDate(p.paid_at)}
                      </div>
                    </div>
                    <div className="text-right font-mono text-sm font-semibold tabular-nums text-emerald-700">
                      {formatCurrencyCents(p.amount_cents, p.currency)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeCode && demoMode && (
              <div className="border-t border-[#E5E2DC] bg-[#FAF9F6] px-5 py-3.5 text-[11px] text-[#4B5563]">
                <div className="font-semibold text-[#121417]">Test Partner Isolation</div>
                <p className="mt-0.5">
                  Signed in as <code className="font-mono">@{affiliate.code}</code>. Trying to
                  open another partner&apos;s URL returns HTTP <code className="font-mono">403</code>:
                </p>
                <Link
                  href={`/portal/${affiliate.code === 'sarah' ? 'marcus' : 'sarah'}`}
                  className="mt-1.5 inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                >
                  Try visiting @{affiliate.code === 'sarah' ? 'marcus' : 'sarah'}&apos;s portal
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}
          </section>
        </div>

        <PoweredByBadge hidden={enterprise.removePoweredByBadge} />
      </main>
    </div>
  );
}
