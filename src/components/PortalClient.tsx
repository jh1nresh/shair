'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  Layers,
  Lock,
  LogOut,
  ShieldAlert,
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
  { code: 'sarah', name: 'Sarah Chen', email: 'sarah@buildwithsarah.dev', tag: 'Top earner' },
  { code: 'marcus', name: 'Marcus Rivera', email: 'marcus@saasweekly.io', tag: 'Stripe Connect' },
  { code: 'elena', name: 'Elena Rostova', email: 'elena@indiecraft.co', tag: 'Partial refund' },
];

const STATUS_DOT: Record<string, string> = {
  active: 'bg-[#16A34A]',
  approved: 'bg-[#16A34A]',
  paid: 'bg-[#16A34A]',
  pending: 'bg-[#737373]',
  flagged: 'bg-[#DC2626]',
  reversed: 'bg-[#DC2626]',
};

function StatusLabel({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-[#525252]">
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[status] || 'bg-[#A3A3A3]'}`}
      />
      <span className="capitalize">{status}</span>
    </span>
  );
}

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
      .then(
        async (session: {
          authenticated: boolean;
          partner: { code: string } | null;
          demoMode: boolean;
        }) => {
          setDemoMode(session.demoMode);
          const codeToLoad = targetCode || session.partner?.code || null;
          if (codeToLoad) {
            setActiveCode(codeToLoad);
            await fetchPortal(codeToLoad);
          }
          setChecked(true);
        }
      )
      .catch(() => setChecked(true));
  }, [fetchPortal, targetCode]);

  async function handlePartnerSignIn(opts: {
    code: string;
    email?: string;
    accessKey?: string;
    demo?: boolean;
  }) {
    setErrorMsg(null);
    setForbiddenMsg(null);
    const res = await fetch('/api/auth/partner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error || 'Sign-in failed');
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
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] text-sm text-[#737373]">
        Loading partner portal
      </div>
    );
  }

  // Strict Partner Isolation Screen (403 Forbidden)
  if (forbiddenMsg) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-6 py-12 text-[#171717]">
        <div className="w-full max-w-md rounded-[12px] border border-[#171717]/8 bg-white p-8 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
          <div className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-[#DC2626]/20 bg-[#FAFAFA] text-[#DC2626]">
            <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          </div>
          <h1 className="mt-4 text-xl font-medium text-[#171717]">Partner access restricted</h1>
          <p className="mt-2 text-sm leading-6 text-[#525252]">{forbiddenMsg}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSignOut}
              className="h-9 rounded-[8px] bg-[#1E3A8A] px-4 text-xs font-medium text-white transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E]"
            >
              Switch partner account
            </button>
            <Link
              href="/portal"
              className="inline-flex h-9 items-center rounded-[8px] border border-[#171717]/10 bg-white px-4 text-xs font-medium text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5]"
            >
              Go to my portal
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
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-6 py-12 text-[#171717]">
        <div className="w-full max-w-md rounded-[12px] border border-[#171717]/8 bg-white p-8 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2">
              <ShairMark className="h-6 w-6 shrink-0" />
              <span className="text-base font-medium leading-none text-[#171717]">Shair</span>
            </Link>
            <span className="text-xs text-[#737373]">Partner portal</span>
          </div>

          <h1 className="mt-6 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">
            Partner ledger sign in
          </h1>
          <p className="mt-2 text-sm leading-5 text-[#525252]">
            View your <code className="font-mono text-xs">?via=</code> link, conversion funnel,
            pending commissions, and settled payout receipts.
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
            className="mt-6 space-y-4 text-xs"
          >
            <div>
              <label className="font-medium text-[#525252]">Partner handle (?via=)</label>
              <input
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="sarah"
                className="mt-2 h-10 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-sm text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
              />
            </div>

            <div>
              <label className="font-medium text-[#525252]">Partner email</label>
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="sarah@buildwithsarah.dev"
                className="mt-2 h-10 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-sm text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
              />
            </div>

            <div>
              <label className="font-medium text-[#525252]">
                Portal access key <span className="font-normal text-[#737373]">(optional)</span>
              </label>
              <input
                type="password"
                value={accessKeyInput}
                onChange={(e) => setAccessKeyInput(e.target.value)}
                placeholder="shair_pk_..."
                className="mt-2 h-10 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-xs text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
              />
            </div>

            {errorMsg && (
              <div className="rounded-[8px] border border-[#DC2626]/20 bg-[#FAFAFA] px-3 py-2 text-xs text-[#DC2626]">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-[#1E3A8A] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98]"
            >
              <Lock className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>Open earnings ledger</span>
            </button>
          </form>

          {demoMode && (
            <div className="mt-6 border-t border-[#171717]/8 pt-6">
              <div className="text-xs text-[#737373]">Demo partner accounts</div>
              <div className="mt-3 space-y-2">
                {DEMO_PARTNERS.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => handlePartnerSignIn({ code: p.code, demo: true })}
                    className="flex w-full items-center justify-between rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] px-3 py-2.5 text-left transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#1E3A8A]/35 hover:bg-[#F4F4F5]"
                  >
                    <div>
                      <div className="text-xs font-medium text-[#171717]">
                        {p.name}{' '}
                        <span className="font-mono font-normal text-[#737373]">
                          ?via={p.code}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-[#737373]">{p.email}</div>
                    </div>
                    <span className="font-mono text-xs text-[#525252]">{p.tag}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between text-xs text-[#737373]">
            <Link
              href="/join/pulseflow"
              className="font-medium text-[#1E3A8A] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#172E6E]"
            >
              New partner? Join program
            </Link>
            <Link
              href="/dashboard"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#171717]"
            >
              Founder console
            </Link>
          </div>
        </div>
        <PoweredByBadge />
      </div>
    );
  }

  // Authenticated Partner Earnings Dashboard (248px sidebar + fluid 1440px content)
  const { affiliate, program, metrics, commissions, payouts, enterprise } = portal;
  const termSummary =
    program.commission_type === 'percentage'
      ? `${formatBps(program.commission_bps)} recurring${program.recurring_months ? ` (${program.recurring_months} mo)` : ' (lifetime)'}`
      : `${formatCurrencyCents(program.fixed_commission_cents)} fixed bounty`;

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] text-[#171717]">
      {/* Fixed 248px Desktop Sidebar */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-[#171717]/8 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2 overflow-hidden border-b border-[#171717]/8 px-4">
          <Link href="/" className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <ShairMark className="h-6 w-6 shrink-0" />
            <span className="truncate text-sm font-medium leading-none text-[#171717]">
              {program.name}
            </span>
          </Link>
        </div>

        <div className="flex flex-1 flex-col px-3 py-4">
          <div className="mb-2 px-3 text-xs text-[#737373]">Partner portal</div>
          <nav className="space-y-1">
            <a
              href="#ledger"
              className="flex h-9 items-center gap-2 rounded-[8px] border border-[#171717]/8 bg-[#F4F4F5] px-3 text-sm font-medium text-[#171717]"
            >
              <Wallet className="h-4 w-4 shrink-0 text-[#1E3A8A]" strokeWidth={1.5} />
              <span>Earnings ledger</span>
            </a>
            <a
              href="#payouts"
              className="flex h-9 items-center gap-2 rounded-[8px] px-3 text-sm font-normal text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FAFAFA] hover:text-[#171717]"
            >
              <Layers className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
              <span>Payout history</span>
            </a>
          </nav>

          <div className="mt-6 mb-2 px-3 text-xs text-[#737373]">Account</div>
          <div className="rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] p-3 text-xs">
            <div className="font-medium text-[#171717]">{affiliate.name}</div>
            <div className="mt-0.5 font-mono text-[#737373]">@{affiliate.code}</div>
            <div className="mt-2 border-t border-[#171717]/8 pt-2 text-[#525252]">{termSummary}</div>
          </div>

          <div className="mt-6 mb-2 px-3 text-xs text-[#737373]">Surfaces</div>
          <div className="space-y-1">
            <Link
              href="/join/pulseflow"
              className="flex h-9 items-center gap-2 rounded-[8px] px-3 text-sm font-normal text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FAFAFA] hover:text-[#171717]"
            >
              <ArrowUpRight className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
              <span>Program signup</span>
            </Link>
            <Link
              href="/dashboard"
              className="flex h-9 items-center gap-2 rounded-[8px] px-3 text-sm font-normal text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FAFAFA] hover:text-[#171717]"
            >
              <ExternalLink className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
              <span>Founder console</span>
            </Link>
          </div>
        </div>

        <div className="border-t border-[#171717]/8 p-4">
          <button
            type="button"
            onClick={handleSignOut}
            className="flex h-8 w-full items-center justify-center gap-2 rounded-[8px] border border-[#171717]/10 bg-white px-3 text-xs font-medium text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#DC2626]/30 hover:text-[#DC2626]"
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header */}
        <header className="flex h-14 items-center justify-between border-b border-[#171717]/8 bg-white px-4 lg:hidden">
          <Link href="/" className="flex items-center gap-2">
            <ShairMark className="h-5 w-5 shrink-0" />
            <span className="text-sm font-medium text-[#171717]">{program.name}</span>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[#171717]/10 px-2.5 text-xs text-[#525252]"
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>Sign out</span>
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-8 lg:px-8">
          {/* Context Header (no greeting headline) */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#171717]/8 pb-6">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">
                  {affiliate.name}
                </h1>
                <StatusLabel status={affiliate.status} />
              </div>
              <p className="mt-1 text-sm text-[#525252]">
                {termSummary} · {program.cookie_window_days}-day cookie · min payout{' '}
                {formatCurrencyCents(program.min_payout_cents)} via{' '}
                {affiliate.payout_method.replace('_', ' ')}
              </p>
            </div>

            <div className="text-right">
              <div className="text-xs text-[#737373]">Lifetime earned</div>
              <div className="mt-1 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">
                {formatCurrencyCents(metrics.totalEarnedCents)}
              </div>
            </div>
          </div>

          {/* Referral Link Bar */}
          <section className="mt-6 flex flex-col gap-3 rounded-[12px] border border-[#171717]/8 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span className="shrink-0 text-xs text-[#737373]">Referral link</span>
              <span className="truncate font-mono text-sm text-[#171717]">
                {portal.referralUrl}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopyLink(portal.referralUrl)}
                className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-[#1E3A8A] px-4 text-xs font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98]"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span>Copy referral link</span>
                  </>
                )}
              </button>
              <a
                href={portal.referralUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-[#171717]/10 bg-white px-3 text-xs font-medium text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5] hover:text-[#171717]"
              >
                <span>Open</span>
                <ExternalLink className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
              </a>
            </div>
          </section>

          {/* 4 Numbers-Only Stat Cards */}
          <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-[12px] border border-[#171717]/8 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="text-xs text-[#737373]">Verified clicks</div>
              <div className="mt-3 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">
                {metrics.clicks}
              </div>
              <div className="mt-3 text-xs text-[#737373]">
                {program.cookie_window_days}-day attribution window
              </div>
            </div>

            <div className="rounded-[12px] border border-[#171717]/8 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="text-xs text-[#737373]">Paid conversions</div>
              <div className="mt-3 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">
                {metrics.conversions}
              </div>
              <div className="mt-3 text-xs text-[#737373]">
                {formatPercent(metrics.conversionRate)} rate ·{' '}
                {formatCurrencyCents(metrics.drivenRevenueCents)} sales
              </div>
            </div>

            <div className="rounded-[12px] border border-[#171717]/8 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="text-xs text-[#737373]">Pending &amp; approved</div>
              <div className="mt-3 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">
                {formatCurrencyCents(metrics.pendingCents + metrics.approvedCents)}
              </div>
              <div className="mt-3 text-xs text-[#737373]">
                {formatCurrencyCents(metrics.approvedCents)} approved ·{' '}
                {formatCurrencyCents(metrics.pendingCents)} pending
              </div>
            </div>

            <div className="rounded-[12px] border border-[#171717]/8 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="text-xs text-[#737373]">Paid out</div>
              <div className="mt-3 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">
                {formatCurrencyCents(metrics.paidCents)}
              </div>
              <div className="mt-3 text-xs text-[#737373]">
                {payouts.length} completed transfer{payouts.length === 1 ? '' : 's'}
              </div>
            </div>
          </section>

          {/* Commission Ledger & Payout History */}
          <div className="mt-6 grid gap-6 xl:grid-cols-12">
            <section
              id="ledger"
              className="overflow-hidden rounded-[12px] border border-[#171717]/8 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] xl:col-span-7"
            >
              <div className="border-b border-[#171717]/8 px-6 py-4">
                <h2 className="text-sm font-medium text-[#171717]">Commission activity</h2>
                <p className="mt-1 text-xs text-[#737373]">
                  Stripe invoice accruals and proportional refund adjustments
                </p>
              </div>

              {commissions.length === 0 ? (
                <div className="px-6 py-12 text-center text-xs text-[#737373]">
                  No commissions recorded yet. Share your referral link to track conversions.
                </div>
              ) : (
                <div className="divide-y divide-[#171717]/8">
                  {commissions.map((c) => {
                    const net = c.commission_cents - c.clawed_back_cents;
                    return (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-4 px-6 py-4 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-medium text-[#171717]">
                              {c.stripe_invoice_id || c.id}
                            </span>
                            <StatusLabel status={c.status} />
                          </div>
                          <div className="mt-1 text-xs text-[#737373]">
                            Sale {formatCurrencyCents(c.gross_amount_cents, c.currency)}
                            {c.clawed_back_cents > 0 && (
                              <span className="ml-2 font-mono text-[#DC2626]">
                                −{formatCurrencyCents(c.clawed_back_cents, c.currency)} refund adj
                              </span>
                            )}{' '}
                            · {formatShortDate(c.created_at)}
                          </div>
                        </div>
                        <div
                          className={`shrink-0 text-right font-mono text-sm font-medium tabular-nums ${
                            net > 0 ? 'text-[#16A34A]' : 'text-[#737373]'
                          }`}
                        >
                          {net > 0 ? '+' : ''}
                          {formatCurrencyCents(net, c.currency)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section
              id="payouts"
              className="overflow-hidden rounded-[12px] border border-[#171717]/8 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] xl:col-span-5"
            >
              <div className="border-b border-[#171717]/8 px-6 py-4">
                <h2 className="text-sm font-medium text-[#171717]">Payout history</h2>
                <p className="mt-1 text-xs text-[#737373]">
                  Destination: {affiliate.payout_details || affiliate.email}
                </p>
              </div>

              {payouts.length === 0 ? (
                <div className="px-6 py-12 text-center text-xs text-[#737373]">
                  No payouts settled yet. Payouts release once balance reaches{' '}
                  {formatCurrencyCents(program.min_payout_cents)}.
                </div>
              ) : (
                <div className="divide-y divide-[#171717]/8">
                  {payouts.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-4 px-6 py-4 text-xs"
                    >
                      <div>
                        <div className="font-medium capitalize text-[#171717]">
                          {p.method.replace('_', ' ')} transfer
                        </div>
                        <div className="mt-1 font-mono text-[#737373]">
                          {p.reference_note} · {formatShortDate(p.paid_at)}
                        </div>
                      </div>
                      <div className="text-right font-mono text-sm font-medium tabular-nums text-[#171717]">
                        {formatCurrencyCents(p.amount_cents, p.currency)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeCode && demoMode && (
                <div className="border-t border-[#171717]/8 bg-[#FAFAFA] px-6 py-4 text-xs text-[#525252]">
                  <div className="font-medium text-[#171717]">Partner isolation check</div>
                  <p className="mt-1 leading-5">
                    Signed in as <code className="font-mono">@{affiliate.code}</code>. Requesting
                    another partner&apos;s URL returns HTTP <code className="font-mono">403</code>.
                  </p>
                  <Link
                    href={`/portal/${affiliate.code === 'sarah' ? 'marcus' : 'sarah'}`}
                    className="mt-2 inline-flex items-center gap-1 font-medium text-[#1E3A8A] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#172E6E]"
                  >
                    <span>
                      Test visiting @{affiliate.code === 'sarah' ? 'marcus' : 'sarah'}&apos;s portal
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  </Link>
                </div>
              )}
            </section>
          </div>

          <PoweredByBadge hidden={enterprise.removePoweredByBadge} />
        </main>
      </div>
    </div>
  );
}
