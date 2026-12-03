'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Play,
  Plus,
  RefreshCcw,
  ShieldAlert,
  Terminal,
  Users,
  Wallet,
} from 'lucide-react';
import { formatBps, formatCurrencyCents, formatPercent, formatShortDate } from '@/lib/format';
import { ShairMark } from './PoweredByBadge';

interface OverviewData {
  kpis: {
    totalRevenueCents: number;
    pendingCommissionsCents: number;
    paidOutCents: number;
    totalClawedBackCents: number;
    activeAffiliates: number;
    pendingAffiliates: number;
    validClicks: number;
    totalConversions: number;
    conversionRate: number;
    flaggedCommissions: number;
  };
  programs: Array<{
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
    auto_approve_affiliates: number;
    block_same_domain: number;
    status: 'active' | 'paused';
    affiliate_count: number;
    net_revenue_cents: number;
  }>;
  affiliates: Array<{
    id: string;
    program_id: string;
    code: string;
    name: string;
    email: string;
    payout_method: string;
    payout_details: string;
    status: 'active' | 'pending' | 'paused' | 'blocked';
    program_name: string;
    program_slug: string;
    click_count: number;
    conversion_count: number;
    driven_revenue_cents: number;
    pending_commission_cents: number;
    paid_commission_cents: number;
    fraud_flag_count: number;
  }>;
  commissions: Array<{
    id: string;
    affiliate_code: string;
    affiliate_name: string;
    program_name: string;
    stripe_event_id: string;
    stripe_invoice_id: string | null;
    stripe_charge_id: string | null;
    customer_email: string | null;
    currency: string;
    gross_amount_cents: number;
    commission_cents: number;
    clawed_back_cents: number;
    refunded_gross_cents: number;
    status: string;
    fraud_flags_json: string;
    created_at: string;
  }>;
  payouts: Array<{
    id: string;
    affiliate_code: string;
    affiliate_name: string;
    affiliate_email: string;
    payout_details: string;
    amount_cents: number;
    currency: string;
    method: string;
    reference_note: string;
    status: string;
    commission_count: number;
    paid_at: string;
  }>;
  fraudEvents: Array<{
    id: string;
    affiliate_code: string | null;
    affiliate_name: string | null;
    event_type: string;
    severity: string;
    reason: string;
    created_at: string;
  }>;
  apiKeys: Array<{
    id: string;
    name: string;
    key_prefix: string;
    scope: string;
    last_used_at: string | null;
    created_at: string;
  }>;
  enterprise: {
    tier: string;
    removePoweredByBadge: boolean;
    customPortalDomain: string | null;
    automatedStripeConnectPayouts: boolean;
    automatedWisePayouts: boolean;
    multiProgramRbac: boolean;
  };
}

type TabId = 'overview' | 'programs' | 'simulator' | 'install';

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  paid: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  paused: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  flagged: 'bg-amber-100 text-amber-900 border-amber-300',
  blocked: 'bg-rose-50 text-rose-800 border-rose-200',
  reversed: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function DashboardClient({ initialTab }: { initialTab?: string }) {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [demoMode, setDemoMode] = useState(true);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<TabId>(
    initialTab === 'programs' || initialTab === 'simulator' || initialTab === 'install'
      ? initialTab
      : 'overview'
  );
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create program form state
  const [progName, setProgName] = useState('');
  const [progSlug, setProgSlug] = useState('');
  const [progUrl, setProgUrl] = useState('https://myapp.com');
  const [progType, setProgType] = useState<'percentage' | 'fixed'>('percentage');
  const [progPercent, setProgPercent] = useState('25');
  const [progFixed, setProgFixed] = useState('50');
  const [progRecurring, setProgRecurring] = useState('12');
  const [progCookieDays, setProgCookieDays] = useState('60');
  const [progMinPayout, setProgMinPayout] = useState('50');
  const [progAutoApprove, setProgAutoApprove] = useState(true);
  const [progBlockSameDomain, setProgBlockSameDomain] = useState(true);

  // Simulator state
  const [simCode, setSimCode] = useState('sarah');
  const [simAmount, setSimAmount] = useState('199');
  const [simCustomerEmail, setSimCustomerEmail] = useState('newbuyer@orbit-saas.io');
  const [simRefundPct, setSimRefundPct] = useState('50');
  const [simLastEventId, setSimLastEventId] = useState<string | null>(null);
  const [simLogs, setSimLogs] = useState<Array<{ ts: string; title: string; payload: unknown }>>([]);
  const [simRunning, setSimRunning] = useState(false);

  // API key creation state
  const [newKeyName, setNewKeyName] = useState('');
  const [createdSecretKey, setCreatedSecretKey] = useState<string | null>(null);

  const [origin, setOrigin] = useState('http://localhost:3104');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  }, []);

  const copyText = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      showToast('Copy failed — copy manually from snippet.');
    }
  }, [showToast]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/dashboard/overview', { cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) throw new Error('Failed to load dashboard');
      const json = (await res.json()) as OverviewData;
      setData(json);
      if (json.affiliates.length > 0 && !json.affiliates.some((a) => a.code === simCode)) {
        const firstActive = json.affiliates.find((a) => a.status === 'active') || json.affiliates[0];
        if (firstActive) setSimCode(firstActive.code);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to refresh dashboard');
    } finally {
      setLoading(false);
    }
  }, [showToast, simCode]);

  useEffect(() => {
    fetch('/api/auth/admin', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json: { authenticated: boolean; demoMode: boolean }) => {
        setAuthenticated(json.authenticated);
        setDemoMode(json.demoMode);
        setAuthChecked(true);
        if (json.authenticated) {
          loadOverview();
        }
      })
      .catch(() => setAuthChecked(true));
  }, [loadOverview]);

  async function handleLogin(useDemo: boolean) {
    setAuthError(null);
    const res = await fetch('/api/auth/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(useDemo ? { demo: true } : { password }),
    });
    const json = await res.json();
    if (!res.ok) {
      setAuthError(json.error || 'Authentication failed');
      return;
    }
    setAuthenticated(true);
    setPassword('');
    await loadOverview();
  }

  async function handleLogout() {
    await fetch('/api/auth/admin', { method: 'DELETE' });
    setAuthenticated(false);
    setData(null);
  }

  async function handleAffiliateStatus(affiliateId: string, status: string) {
    const res = await fetch(`/api/affiliates/${affiliateId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      showToast(`Affiliate status updated to "${status}".`);
      await loadOverview();
    } else {
      const j = await res.json();
      showToast(j.error || 'Failed to update affiliate.');
    }
  }

  async function handleCommissionStatus(commissionId: string, status: string) {
    const res = await fetch(`/api/commissions/${commissionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      showToast(`Commission marked as "${status}".`);
      await loadOverview();
    } else {
      const j = await res.json();
      showToast(j.error || 'Failed to update commission.');
    }
  }

  async function handleRunPayoutBatch(affiliateId?: string) {
    const res = await fetch('/api/payouts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        affiliateId: affiliateId || undefined,
        includePending: true,
        ignoreThreshold: Boolean(affiliateId),
        referenceNote: `PAYOUT-${new Date().toISOString().slice(0, 10)}`,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || 'No eligible payouts to run.');
      return;
    }
    const count = json.payouts?.length ?? 0;
    showToast(`Marked ${count} affiliate payout batch${count === 1 ? '' : 'es'} paid.`);
    await loadOverview();
  }

  async function handleCreateProgram(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/programs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: progName,
        slug: progSlug || undefined,
        productUrl: progUrl,
        commissionType: progType,
        commissionPercent: Number(progPercent),
        fixedCommissionDollars: Number(progFixed),
        recurringMonths: progRecurring.trim() === '' ? null : Number(progRecurring),
        cookieWindowDays: Number(progCookieDays),
        minPayoutDollars: Number(progMinPayout),
        autoApproveAffiliates: progAutoApprove,
        blockSameDomain: progBlockSameDomain,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || 'Failed to create program.');
      return;
    }
    setProgName('');
    setProgSlug('');
    showToast(`Created program "${json.program.name}".`);
    await loadOverview();
  }

  async function handleToggleProgram(id: string, currentStatus: string) {
    const next = currentStatus === 'active' ? 'paused' : 'active';
    const res = await fetch(`/api/programs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) {
      showToast(`Program ${next === 'active' ? 'resumed' : 'paused'}.`);
      await loadOverview();
    }
  }

  async function runSimulator(
    action: 'click' | 'invoice_paid' | 'refund' | 'self_referral',
    replayEventId?: string
  ) {
    setSimRunning(true);
    try {
      const res = await fetch('/api/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          code: simCode,
          amountDollars: Number(simAmount),
          customerEmail: simCustomerEmail,
          refundPercent: Number(simRefundPct),
          replayEventId,
        }),
      });
      const json = await res.json();
      if (json.eventId && action === 'invoice_paid' && !replayEventId) {
        setSimLastEventId(json.eventId);
      }
      setSimLogs((prev) => [
        {
          ts: new Date().toLocaleTimeString(),
          title: replayEventId
            ? `REPLAY ${action} (${replayEventId})`
            : `${action.toUpperCase()} · @${simCode}`,
          payload: json,
        },
        ...prev.slice(0, 9),
      ]);
      if (res.ok) {
        showToast(
          replayEventId
            ? 'Replayed webhook: deduplicated cleanly (idempotent no-op).'
            : `Simulated ${action.replace('_', ' ')} successfully.`
        );
        await loadOverview();
      } else {
        showToast(json.error || 'Simulation failed');
      }
    } finally {
      setSimRunning(false);
    }
  }

  async function handleGenerateApiKey(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newKeyName || 'Production Backend Key' }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || 'Failed to generate key.');
      return;
    }
    setCreatedSecretKey(json.secretKey);
    setNewKeyName('');
    showToast('New admin API key created — copy it now.');
    await loadOverview();
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] text-sm text-[#71717A]">
        Verifying founder session…
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F6] px-6 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[#E5E2DC] bg-white p-8 shadow-[0_10px_30px_rgba(18,20,23,0.06)]">
          <div className="flex items-center gap-2.5">
            <ShairMark className="h-7 w-7" />
            <span className="text-lg font-semibold text-[#121417]">Shair</span>
            <span className="rounded-full bg-[#F3F1EC] px-2.5 py-0.5 font-mono text-[11px] text-[#4B5563]">
              Founder Admin
            </span>
          </div>

          <h1 className="mt-5 font-serif text-3xl text-[#121417]">
            Sign in to Founder Console
          </h1>
          <p className="mt-1.5 text-sm text-[#4B5563]">
            All admin APIs enforce signed session cookies or scoped API keys. Partner tokens
            are strictly isolated.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLogin(false);
            }}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="founder-password"
                className="block text-xs font-semibold uppercase tracking-wide text-[#4B5563]"
              >
                Admin Password
              </label>
              <input
                id="founder-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="SHAIR_ADMIN_PASSWORD"
                className="mt-1.5 w-full rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#121417] focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
            </div>

            {authError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#121417] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#23272F]"
            >
              <Lock className="h-4 w-4" />
              Sign In
            </button>
          </form>

          {demoMode && (
            <div className="mt-5 border-t border-[#E5E2DC] pt-5">
              <button
                type="button"
                onClick={() => handleLogin(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
              >
                Enter Demo Founder Workspace
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <p className="mt-2 text-center font-mono text-[11px] text-[#71717A]">
                Local demo password: shair-demo-admin
              </p>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between text-xs text-[#71717A]">
            <Link href="/" className="hover:text-[#121417]">
              ← Back to Landing
            </Link>
            <Link href="/portal" className="hover:text-[#121417]">
              Partner Portal →
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeProgram = data?.programs[0];
  const scriptSnippet = `<script src="${origin}/shair.js" data-program="${activeProgram?.slug || 'pulseflow'}" data-cookie-days="${activeProgram?.cookie_window_days || 60}" async></script>`;
  const checkoutSnippet = `// Pass Shair referral into Stripe Checkout Session
const ref = typeof window !== 'undefined' ? window.Shair?.referral : undefined;

const session = await stripe.checkout.sessions.create({
  mode: 'subscription',
  client_reference_id: ref || undefined,
  metadata: ref ? { shair_referral: ref } : undefined,
  line_items: [{ price: 'price_pro_monthly', quantity: 1 }],
  success_url: 'https://yourapp.com/welcome',
  cancel_url: 'https://yourapp.com/pricing',
});`;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#121417]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E2DC] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5">
              <ShairMark className="h-7 w-7" />
              <span className="text-base font-semibold tracking-tight">Shair</span>
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-800 border border-emerald-200">
                Founder Console
              </span>
            </Link>

            <nav className="hidden items-center gap-1 md:flex">
              {(
                [
                  { id: 'overview', label: 'Affiliates & Payouts', icon: Wallet },
                  { id: 'programs', label: 'Programs', icon: Layers },
                  { id: 'simulator', label: 'Webhook Simulator', icon: Play },
                  { id: 'install', label: 'Install & API Keys', icon: Terminal },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      active
                        ? 'bg-[#121417] text-white'
                        : 'text-[#4B5563] hover:bg-[#F3F1EC] hover:text-[#121417]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/portal"
              className="hidden rounded-lg border border-[#E5E2DC] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#4B5563] transition hover:border-[#121417] hover:text-[#121417] sm:inline-flex"
            >
              Partner Portal
            </Link>
            <button
              type="button"
              onClick={loadOverview}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4B5563] transition hover:border-[#121417] hover:text-[#121417]"
              title="Refresh data"
            >
              <RefreshCcw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4B5563] transition hover:border-rose-300 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div className="flex gap-1 overflow-x-auto border-t border-[#E5E2DC] px-4 py-2 md:hidden">
          {(['overview', 'programs', 'simulator', 'install'] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                tab === id ? 'bg-[#121417] text-white' : 'text-[#4B5563]'
              }`}
            >
              {id}
            </button>
          ))}
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-[#121417] px-4 py-3 text-xs font-medium text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* KPI Strip */}
        {data && (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-[#E5E2DC] bg-white p-5 shadow-[0_1px_3px_rgba(18,20,23,0.03)]">
              <div className="text-xs font-medium text-[#71717A]">
                Affiliate-Driven Revenue
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#121417]">
                {formatCurrencyCents(data.kpis.totalRevenueCents)}
              </div>
              <div className="mt-1.5 text-[11px] text-emerald-700">
                Net after refunds · 0% platform cut
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5E2DC] bg-white p-5 shadow-[0_1px_3px_rgba(18,20,23,0.03)]">
              <div className="text-xs font-medium text-[#71717A]">Pending Commissions</div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-700">
                {formatCurrencyCents(data.kpis.pendingCommissionsCents)}
              </div>
              <div className="mt-1.5 text-[11px] text-[#71717A]">
                {data.kpis.totalClawedBackCents > 0
                  ? `${formatCurrencyCents(data.kpis.totalClawedBackCents)} auto-clawed back`
                  : 'Ready for next payout batch'}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5E2DC] bg-white p-5 shadow-[0_1px_3px_rgba(18,20,23,0.03)]">
              <div className="text-xs font-medium text-[#71717A]">Paid Out to Partners</div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
                {formatCurrencyCents(data.kpis.paidOutCents)}
              </div>
              <div className="mt-1.5 text-[11px] text-[#71717A]">
                {data.payouts.length} settled payout batch{data.payouts.length === 1 ? '' : 'es'}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5E2DC] bg-white p-5 shadow-[0_1px_3px_rgba(18,20,23,0.03)]">
              <div className="text-xs font-medium text-[#71717A]">Active Affiliates</div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#121417]">
                {data.kpis.activeAffiliates}
              </div>
              <div className="mt-1.5 text-[11px] text-[#71717A]">
                {data.kpis.pendingAffiliates} awaiting approval · {data.programs.length} programs
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5E2DC] bg-white p-5 shadow-[0_1px_3px_rgba(18,20,23,0.03)]">
              <div className="text-xs font-medium text-[#71717A]">Click → Paid Conv.</div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#121417]">
                {formatPercent(data.kpis.conversionRate)}
              </div>
              <div className="mt-1.5 text-[11px] text-[#71717A]">
                {data.kpis.totalConversions} conversions / {data.kpis.validClicks} valid clicks
              </div>
            </div>
          </section>
        )}

        {/* TAB 1: OVERVIEW — AFFILIATES + PAYOUTS + COMMISSIONS + FRAUD */}
        {data && tab === 'overview' && (
          <div className="mt-8 space-y-8">
            {/* Affiliates & Batch Payouts */}
            <section className="overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white shadow-[0_1px_3px_rgba(18,20,23,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E2DC] px-6 py-4">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-[#121417]">
                    <Users className="h-4 w-4 text-emerald-700" />
                    Affiliates &amp; Partner Payouts
                  </h2>
                  <p className="mt-0.5 text-xs text-[#71717A]">
                    Approve/pause partners, inspect fraud flags, settle payouts, or export
                    Wise/PayPal/Stripe Connect CSVs.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/api/payouts/export?mode=due"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8D4CC] bg-white px-3 py-2 text-xs font-semibold text-[#121417] transition hover:border-[#121417]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Due CSV
                  </a>
                  <a
                    href="/api/payouts/export?mode=history"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#4B5563] transition hover:border-[#121417] hover:text-[#121417]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Paid History CSV
                  </a>
                  <button
                    type="button"
                    onClick={() => handleRunPayoutBatch()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    Mark Eligible Batch Paid
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E5E2DC] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wide text-[#71717A]">
                    <tr>
                      <th className="px-6 py-3">Partner</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Clicks / Conv.</th>
                      <th className="px-4 py-3 text-right">Driven Rev.</th>
                      <th className="px-4 py-3 text-right">Pending Due</th>
                      <th className="px-4 py-3 text-right">Paid</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]">
                    {data.affiliates.map((aff) => (
                      <tr key={aff.id} className="hover:bg-[#FAF9F6]/70">
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#121417]">{aff.name}</span>
                            <span className="rounded bg-[#F3F1EC] px-1.5 py-0.5 font-mono text-[11px] text-[#4B5563]">
                              ?via={aff.code}
                            </span>
                            {aff.fraud_flag_count > 0 && (
                              <span
                                className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 border border-rose-200"
                                title="Anti-fraud flag logged"
                              >
                                <ShieldAlert className="h-3 w-3" />
                                {aff.fraud_flag_count} flag{aff.fraud_flag_count > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-[#71717A]">
                            {aff.email} · {aff.payout_method.replace('_', ' ')} ({aff.program_slug})
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                              STATUS_BADGE[aff.status] || 'bg-zinc-100 text-zinc-700'
                            }`}
                          >
                            {aff.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-[#4B5563]">
                          {aff.click_count} / {aff.conversion_count}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs font-medium tabular-nums text-[#121417]">
                          {formatCurrencyCents(aff.driven_revenue_cents)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold tabular-nums text-amber-700">
                          {formatCurrencyCents(aff.pending_commission_cents)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs font-medium tabular-nums text-emerald-700">
                          {formatCurrencyCents(aff.paid_commission_cents)}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {aff.status !== 'active' ? (
                              <button
                                type="button"
                                onClick={() => handleAffiliateStatus(aff.id, 'active')}
                                className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                Approve
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAffiliateStatus(aff.id, 'paused')}
                                className="rounded-md border border-[#E5E2DC] bg-white px-2.5 py-1 text-[11px] font-medium text-[#4B5563] hover:border-[#121417] hover:text-[#121417]"
                              >
                                Pause
                              </button>
                            )}
                            {aff.pending_commission_cents > 0 && (
                              <button
                                type="button"
                                onClick={() => handleRunPayoutBatch(aff.id)}
                                className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                Mark Paid
                              </button>
                            )}
                            <Link
                              href={`/portal/${aff.code}`}
                              className="rounded-md border border-[#E5E2DC] bg-[#FAF9F6] px-2 py-1 text-[11px] font-medium text-[#4B5563] hover:border-[#121417] hover:text-[#121417]"
                              title="Inspect partner portal as founder"
                            >
                              Portal ↗
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Bottom 2-column grid: Commissions Ledger + Payouts & Anti-Fraud */}
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Recent Commissions */}
              <section className="overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white lg:col-span-7">
                <div className="flex items-center justify-between border-b border-[#E5E2DC] px-5 py-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#121417]">
                      Stripe Commission Ledger
                    </h3>
                    <p className="text-xs text-[#71717A]">
                      Exact integer-cent earnings &amp; proportional refund clawbacks
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('simulator')}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    + Simulate Webhook
                  </button>
                </div>

                <div className="divide-y divide-[#E5E2DC]">
                  {data.commissions.slice(0, 8).map((c) => {
                    const netCents = c.commission_cents - c.clawed_back_cents;
                    return (
                      <div
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[#121417]">
                              @{c.affiliate_code}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                                STATUS_BADGE[c.status] || 'bg-zinc-100 text-zinc-700'
                              }`}
                            >
                              {c.status}
                            </span>
                            {c.clawed_back_cents > 0 && (
                              <span className="rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] text-rose-700">
                                −{formatCurrencyCents(c.clawed_back_cents)} clawback
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[11px] text-[#71717A]">
                            {c.customer_email || 'Stripe Customer'} ·{' '}
                            <span className="font-mono">
                              {c.stripe_invoice_id || c.stripe_event_id}
                            </span>{' '}
                            · {formatShortDate(c.created_at)}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="text-right font-mono tabular-nums">
                            <div className="font-semibold text-[#121417]">
                              {formatCurrencyCents(netCents, c.currency)}
                            </div>
                            <div className="text-[10px] text-[#71717A]">
                              of {formatCurrencyCents(c.gross_amount_cents, c.currency)}
                            </div>
                          </div>

                          {(c.status === 'flagged' || c.status === 'pending') && (
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => handleCommissionStatus(c.id, 'approved')}
                                className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCommissionStatus(c.id, 'blocked')}
                                className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Right column: Settled Payouts + Anti-Fraud Feed */}
              <div className="space-y-6 lg:col-span-5">
                <section className="overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white">
                  <div className="border-b border-[#E5E2DC] px-5 py-4">
                    <h3 className="text-sm font-semibold text-[#121417]">
                      Settled Payout Batches
                    </h3>
                  </div>
                  <div className="divide-y divide-[#E5E2DC]">
                    {data.payouts.slice(0, 5).map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between px-5 py-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-[#121417]">
                            {p.affiliate_name}{' '}
                            <span className="font-mono font-normal text-[#71717A]">
                              (@{p.affiliate_code})
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#71717A]">
                            {p.method.replace('_', ' ')} · {p.reference_note} ·{' '}
                            {formatShortDate(p.paid_at)}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="font-semibold text-emerald-700">
                            {formatCurrencyCents(p.amount_cents, p.currency)}
                          </div>
                          <div className="text-[10px] text-[#71717A]">
                            {p.commission_count} inv.
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white">
                  <div className="flex items-center justify-between border-b border-[#E5E2DC] px-5 py-4">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#121417]">
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      Anti-Fraud Guard Log
                    </h3>
                    <span className="font-mono text-[11px] text-[#71717A]">
                      {data.fraudEvents.length} events
                    </span>
                  </div>
                  <div className="divide-y divide-[#E5E2DC]">
                    {data.fraudEvents.length === 0 ? (
                      <div className="px-5 py-6 text-center text-xs text-[#71717A]">
                        No suspicious activity recorded.
                      </div>
                    ) : (
                      data.fraudEvents.slice(0, 5).map((fe) => (
                        <div key={fe.id} className="px-5 py-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-semibold text-rose-700">
                              {fe.event_type}
                            </span>
                            <span className="text-[10px] text-[#71717A]">
                              {formatShortDate(fe.created_at)}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-[#4B5563]">
                            {fe.reason}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PROGRAMS MANAGER */}
        {data && tab === 'programs' && (
          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <h2 className="text-base font-semibold text-[#121417]">
                Active Affiliate Programs ({data.programs.length})
              </h2>
              {data.programs.map((p) => {
                const joinUrl = `${origin}/join/${p.slug}`;
                return (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-[#E5E2DC] bg-white p-5 shadow-[0_1px_3px_rgba(18,20,23,0.03)]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-semibold text-[#121417]">{p.name}</h3>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              STATUS_BADGE[p.status]
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-xs text-[#71717A]">
                          slug: {p.slug} · {p.product_url}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleProgram(p.id, p.status)}
                          className="rounded-lg border border-[#E5E2DC] px-3 py-1.5 text-xs font-medium text-[#4B5563] hover:border-[#121417] hover:text-[#121417]"
                        >
                          {p.status === 'active' ? 'Pause' : 'Resume'}
                        </button>
                        <Link
                          href={`/join/${p.slug}`}
                          className="rounded-lg bg-[#121417] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23272F]"
                        >
                          Open Signup Page ↗
                        </Link>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] p-3.5 text-xs sm:grid-cols-4">
                      <div>
                        <div className="text-[11px] text-[#71717A]">Commission</div>
                        <div className="mt-0.5 font-mono font-semibold text-emerald-700">
                          {p.commission_type === 'percentage'
                            ? formatBps(p.commission_bps)
                            : formatCurrencyCents(p.fixed_commission_cents)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#71717A]">Recurring</div>
                        <div className="mt-0.5 font-mono font-semibold text-[#121417]">
                          {p.recurring_months ? `${p.recurring_months} mo` : 'Lifetime'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#71717A]">Cookie Window</div>
                        <div className="mt-0.5 font-mono font-semibold text-[#121417]">
                          {p.cookie_window_days} days
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#71717A]">Min Payout</div>
                        <div className="mt-0.5 font-mono font-semibold text-[#121417]">
                          {formatCurrencyCents(p.min_payout_cents)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#E5E2DC] bg-white px-3 py-2 text-xs">
                      <span className="truncate font-mono text-[#4B5563]">{joinUrl}</span>
                      <button
                        type="button"
                        onClick={() => copyText(p.id, joinUrl)}
                        className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800"
                      >
                        {copiedId === p.id ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy Invite URL
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Create Program Form */}
            <div className="lg:col-span-5">
              <form
                onSubmit={handleCreateProgram}
                className="rounded-2xl border border-[#E5E2DC] bg-white p-6 shadow-[0_1px_3px_rgba(18,20,23,0.03)]"
              >
                <h3 className="flex items-center gap-2 text-base font-semibold text-[#121417]">
                  <Plus className="h-4 w-4 text-emerald-700" />
                  Create Affiliate Program
                </h3>
                <p className="mt-1 text-xs text-[#71717A]">
                  Configure recurring rules, cookie attribution window, and fraud guardrails.
                </p>

                <div className="mt-5 space-y-3.5 text-xs">
                  <div>
                    <label className="font-semibold text-[#4B5563]">Program Name</label>
                    <input
                      required
                      value={progName}
                      onChange={(e) => setProgName(e.target.value)}
                      placeholder="e.g. CloudMetrics Pro Partners"
                      className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-[#4B5563]">Slug (optional)</label>
                      <input
                        value={progSlug}
                        onChange={(e) => setProgSlug(e.target.value)}
                        placeholder="cloudmetrics"
                        className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 font-mono text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#4B5563]">Product URL</label>
                      <input
                        required
                        value={progUrl}
                        onChange={(e) => setProgUrl(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 font-mono text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-[#4B5563]">Commission Model</label>
                      <select
                        value={progType}
                        onChange={(e) => setProgType(e.target.value as 'percentage' | 'fixed')}
                        className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                      >
                        <option value="percentage">Percentage (%)</option>
                        <option value="fixed">Fixed Bounty ($)</option>
                      </select>
                    </div>
                    {progType === 'percentage' ? (
                      <div>
                        <label className="font-semibold text-[#4B5563]">Commission %</label>
                        <input
                          type="number"
                          min="1"
                          max="100"
                          step="0.5"
                          value={progPercent}
                          onChange={(e) => setProgPercent(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="font-semibold text-[#4B5563]">Fixed Bounty ($)</label>
                        <input
                          type="number"
                          min="1"
                          max="10000"
                          value={progFixed}
                          onChange={(e) => setProgFixed(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold text-[#4B5563]">Recurring (mo)</label>
                      <input
                        value={progRecurring}
                        onChange={(e) => setProgRecurring(e.target.value)}
                        placeholder="Blank = Lifetime"
                        className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-2.5 py-2 font-mono text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#4B5563]">Cookie Days</label>
                      <input
                        type="number"
                        min="1"
                        max="365"
                        value={progCookieDays}
                        onChange={(e) => setProgCookieDays(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-2.5 py-2 font-mono text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#4B5563]">Min Payout ($)</label>
                      <input
                        type="number"
                        min="0"
                        value={progMinPayout}
                        onChange={(e) => setProgMinPayout(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-2.5 py-2 font-mono text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    <label className="flex items-center gap-2 text-xs text-[#4B5563]">
                      <input
                        type="checkbox"
                        checked={progAutoApprove}
                        onChange={(e) => setProgAutoApprove(e.target.checked)}
                        className="rounded border-[#D8D4CC] text-emerald-600"
                      />
                      Auto-approve new partner signups on /join/[slug]
                    </label>
                    <label className="flex items-center gap-2 text-xs text-[#4B5563]">
                      <input
                        type="checkbox"
                        checked={progBlockSameDomain}
                        onChange={(e) => setProgBlockSameDomain(e.target.checked)}
                        className="rounded border-[#D8D4CC] text-emerald-600"
                      />
                      Flag same-company domain self-referrals automatically
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="mt-2 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
                  >
                    Create Program
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* TAB 3: WEBHOOK & ATTRIBUTION SIMULATOR */}
        {data && tab === 'simulator' && (
          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#E5E2DC] bg-white p-6 lg:col-span-5">
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#121417]">
                <Play className="h-4 w-4 text-emerald-700" />
                Live Stripe Webhook &amp; Attribution Simulator
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">
                Test the full lifecycle without live Stripe keys. Every simulated webhook signs
                an authentic <code className="font-mono">HMAC-SHA256 stripe-signature</code>{' '}
                header and writes directly to SQLite.
              </p>

              <div className="mt-5 space-y-3.5 text-xs">
                <div>
                  <label className="font-semibold text-[#4B5563]">Target Affiliate</label>
                  <select
                    value={simCode}
                    onChange={(e) => setSimCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                  >
                    {data.affiliates.map((a) => (
                      <option key={a.id} value={a.code}>
                        {a.name} (?via={a.code}) — {a.status}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-[#4B5563]">Invoice Amount ($)</label>
                    <input
                      type="number"
                      min="1"
                      max="100000"
                      value={simAmount}
                      onChange={(e) => setSimAmount(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#4B5563]">Refund Clawback (%)</label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={simRefundPct}
                      onChange={(e) => setSimRefundPct(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 font-mono text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-[#4B5563]">Customer Email</label>
                  <input
                    type="email"
                    value={simCustomerEmail}
                    onChange={(e) => setSimCustomerEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="mt-5 grid gap-2.5">
                <button
                  type="button"
                  disabled={simRunning}
                  onClick={() => runSimulator('click')}
                  className="flex items-center justify-between rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-4 py-2.5 text-xs font-semibold text-[#121417] transition hover:border-[#121417]"
                >
                  <span>1. Simulate Click (?via={simCode})</span>
                  <span className="font-mono text-[#71717A]">POST /api/track/click</span>
                </button>

                <button
                  type="button"
                  disabled={simRunning}
                  onClick={() => runSimulator('invoice_paid')}
                  className="flex items-center justify-between rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <span>2. Simulate Stripe invoice.paid (${simAmount})</span>
                  <span className="font-mono text-emerald-100">HMAC-SHA256</span>
                </button>

                <button
                  type="button"
                  disabled={simRunning}
                  onClick={() => runSimulator('refund')}
                  className="flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                >
                  <span>3. Simulate charge.refunded ({simRefundPct}% clawback)</span>
                  <span className="font-mono text-amber-700">Proportional</span>
                </button>

                <button
                  type="button"
                  disabled={simRunning}
                  onClick={() => runSimulator('self_referral')}
                  className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 transition hover:bg-rose-100"
                >
                  <span>4. Simulate Self-Referral Fraud Attempt</span>
                  <span className="font-mono text-rose-600">Auto-Block</span>
                </button>

                {simLastEventId && (
                  <button
                    type="button"
                    disabled={simRunning}
                    onClick={() => runSimulator('invoice_paid', simLastEventId)}
                    className="flex items-center justify-between rounded-xl border border-[#E5E2DC] bg-white px-4 py-2.5 text-xs font-semibold text-[#4B5563] transition hover:border-[#121417] hover:text-[#121417]"
                  >
                    <span>5. Replay Last Event ID (Test Idempotency)</span>
                    <span className="font-mono text-[10px]">{simLastEventId}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5E2DC] bg-[#0E1116] p-6 text-emerald-100 lg:col-span-7">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="font-mono text-xs font-semibold text-white">
                  Live Webhook Verification &amp; Ledger Output
                </span>
                <span className="font-mono text-[11px] text-emerald-400">
                  {simLogs.length} event{simLogs.length === 1 ? '' : 's'}
                </span>
              </div>

              {simLogs.length === 0 ? (
                <div className="py-16 text-center font-mono text-xs text-zinc-400">
                  Trigger Step 1 → Step 2 → Step 3 on the left to inspect signed Stripe webhook
                  receipts and real-time KPI updates.
                </div>
              ) : (
                <div className="mt-4 max-h-[520px] space-y-4 overflow-y-auto pr-1">
                  {simLogs.map((entry, idx) => (
                    <div
                      key={`${entry.ts}-${idx}`}
                      className="rounded-xl border border-white/10 bg-white/5 p-3.5"
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-semibold text-emerald-300">{entry.title}</span>
                        <span className="text-zinc-400">{entry.ts}</span>
                      </div>
                      <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-zinc-200">
                        {JSON.stringify(entry.payload, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: INSTALL SNIPPET & API KEYS */}
        {data && tab === 'install' && (
          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <section className="rounded-2xl border border-[#E5E2DC] bg-white p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#121417]">
                    1. Drop-In Attribution Script
                  </h2>
                  <button
                    type="button"
                    onClick={() => copyText('script', scriptSnippet)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] px-2.5 py-1 text-xs font-semibold text-[#121417] hover:border-emerald-600"
                  >
                    {copiedId === 'script' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-3 overflow-x-auto rounded-xl bg-[#0E1116] p-4 font-mono text-xs text-emerald-300">
                  <code>{scriptSnippet}</code>
                </pre>
              </section>

              <section className="rounded-2xl border border-[#E5E2DC] bg-white p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#121417]">
                    2. Pass Referral into Stripe Checkout
                  </h2>
                  <button
                    type="button"
                    onClick={() => copyText('checkout', checkoutSnippet)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DC] px-2.5 py-1 text-xs font-semibold text-[#121417] hover:border-emerald-600"
                  >
                    {copiedId === 'checkout' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-3 overflow-x-auto rounded-xl bg-[#0E1116] p-4 font-mono text-xs leading-relaxed text-zinc-200">
                  <code>{checkoutSnippet}</code>
                </pre>
              </section>

              <section className="rounded-2xl border border-[#E5E2DC] bg-white p-6">
                <h2 className="text-base font-semibold text-[#121417]">
                  3. Stripe Webhook Endpoint
                </h2>
                <p className="mt-1 text-xs text-[#4B5563]">
                  Subscribe to <code className="font-mono">checkout.session.completed</code>,{' '}
                  <code className="font-mono">invoice.paid</code>,{' '}
                  <code className="font-mono">charge.refunded</code>, and{' '}
                  <code className="font-mono">invoice.voided</code>.
                </p>
                <div className="mt-3 flex items-center justify-between rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-xs text-[#121417]">
                  <span>{origin}/api/webhooks/stripe</span>
                  <button
                    type="button"
                    onClick={() => copyText('wh', `${origin}/api/webhooks/stripe`)}
                    className="font-sans font-semibold text-emerald-700"
                  >
                    {copiedId === 'wh' ? 'Copied' : 'Copy URL'}
                  </button>
                </div>
              </section>
            </div>

            <div className="space-y-6 lg:col-span-5">
              <section className="rounded-2xl border border-[#E5E2DC] bg-white p-6">
                <h2 className="flex items-center gap-2 text-base font-semibold text-[#121417]">
                  <KeyRound className="h-4 w-4 text-emerald-700" />
                  Admin API Keys
                </h2>
                <p className="mt-1 text-xs text-[#71717A]">
                  Keys are stored as SHA-256 hashes. Pass via{' '}
                  <code className="font-mono">Authorization: Bearer &lt;key&gt;</code>.
                </p>

                <form onSubmit={handleGenerateApiKey} className="mt-4 flex gap-2">
                  <input
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder="Key label (e.g. Production Backend)"
                    className="flex-1 rounded-lg border border-[#D8D4CC] bg-[#FAF9F6] px-3 py-2 text-xs focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#121417] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#23272F]"
                  >
                    Generate
                  </button>
                </form>

                {createdSecretKey && (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs">
                    <div className="font-semibold text-emerald-900">
                      Copy your secret key now (shown once):
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-2 font-mono text-[11px] text-[#121417] border border-emerald-200">
                      <span className="truncate">{createdSecretKey}</span>
                      <button
                        type="button"
                        onClick={() => copyText('secret', createdSecretKey)}
                        className="shrink-0 font-sans font-semibold text-emerald-700"
                      >
                        {copiedId === 'secret' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-5 divide-y divide-[#E5E2DC] border-t border-[#E5E2DC]">
                  {data.apiKeys.map((k) => (
                    <div key={k.id} className="flex items-center justify-between py-3 text-xs">
                      <div>
                        <div className="font-semibold text-[#121417]">{k.name}</div>
                        <div className="font-mono text-[11px] text-[#71717A]">
                          {k.key_prefix}••••••••
                        </div>
                      </div>
                      <span className="rounded bg-[#F3F1EC] px-2 py-0.5 font-mono text-[10px] text-[#4B5563]">
                        {k.scope}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-[#E5E2DC] bg-[#FAF9F6] p-5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#121417]">Edition Boundary (`ee/`)</span>
                  <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#4B5563] border border-[#E5E2DC]">
                    {data.enterprise.tier}
                  </span>
                </div>
                <ul className="mt-3 space-y-1.5 text-[#4B5563]">
                  <li>
                    White-label badge removal:{' '}
                    <strong className="text-[#121417]">
                      {data.enterprise.removePoweredByBadge ? 'Enabled' : 'Cloud Pro ($29/mo)'}
                    </strong>
                  </li>
                  <li>
                    Custom portal domain:{' '}
                    <strong className="text-[#121417]">
                      {data.enterprise.customPortalDomain || 'Cloud Pro (partners.yourapp.com)'}
                    </strong>
                  </li>
                  <li>
                    Automated Stripe Connect / Wise:{' '}
                    <strong className="text-[#121417]">
                      {data.enterprise.automatedStripeConnectPayouts
                        ? 'Enabled'
                        : 'CSV Export (OSS) / Auto (Pro)'}
                    </strong>
                  </li>
                </ul>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
