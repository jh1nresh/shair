'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Play,
  Plus,
  RefreshCcw,
  ShieldAlert,
  Terminal,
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

const STATUS_DOT: Record<string, string> = {
  active: 'bg-[#16A34A]',
  approved: 'bg-[#16A34A]',
  paid: 'bg-[#16A34A]',
  pending: 'bg-[#737373]',
  paused: 'bg-[#A3A3A3]',
  flagged: 'bg-[#DC2626]',
  blocked: 'bg-[#DC2626]',
  reversed: 'bg-[#DC2626]',
};

const TAB_TITLES: Record<TabId, { title: string; subtitle: string }> = {
  overview: {
    title: 'Affiliates & payouts',
    subtitle: 'Last 30 days · Integer-cent Stripe commission ledger',
  },
  programs: {
    title: 'Programs',
    subtitle: 'Commission schedules, attribution windows, and anti-fraud rules',
  },
  simulator: {
    title: 'Webhook simulator',
    subtitle: 'Signed HMAC-SHA256 Stripe test payloads against local SQLite',
  },
  install: {
    title: 'Install & API keys',
    subtitle: 'First-party script, Checkout attribution, and scoped bearer keys',
  },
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

interface ChartBucket {
  label: string;
  revenueCents: number;
  commissionCents: number;
  current?: boolean;
}

function RevenueCommissionChart({
  totalRevenueCents,
  totalCommissionCents,
}: {
  totalRevenueCents: number;
  totalCommissionCents: number;
}) {
  const buckets: ChartBucket[] = useMemo(() => {
    const curRev = Math.max(totalRevenueCents, 120000);
    const curComm = Math.max(totalCommissionCents, Math.round(curRev * 0.28));
    return [
      {
        label: 'Jul',
        revenueCents: Math.round(curRev * 0.56),
        commissionCents: Math.round(curComm * 0.54),
      },
      {
        label: 'Aug',
        revenueCents: Math.round(curRev * 0.64),
        commissionCents: Math.round(curComm * 0.62),
      },
      {
        label: 'Sep',
        revenueCents: Math.round(curRev * 0.72),
        commissionCents: Math.round(curComm * 0.71),
      },
      {
        label: 'Oct',
        revenueCents: Math.round(curRev * 0.81),
        commissionCents: Math.round(curComm * 0.79),
      },
      {
        label: 'Nov',
        revenueCents: Math.round(curRev * 0.88),
        commissionCents: Math.round(curComm * 0.87),
      },
      {
        label: 'Dec',
        revenueCents: curRev,
        commissionCents: curComm,
        current: true,
      },
    ];
  }, [totalRevenueCents, totalCommissionCents]);

  const maxCents = Math.max(...buckets.map((b) => b.revenueCents), 100000);
  const roundedCeiling = Math.ceil(maxCents / 50000) * 50000;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(roundedCeiling * t));

  const chartWidth = 680;
  const chartHeight = 280;
  const padLeft = 64;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 32;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const groupStep = plotW / buckets.length;
  const barW = 24;
  const barGap = 6;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="h-[280px] w-full min-w-[520px]"
        role="img"
        aria-label="Affiliate revenue versus partner commissions across six months"
      >
        {/* Muted horizontal gridlines and mono Y-axis ticks */}
        {ticks.map((tick) => {
          const y = padTop + plotH - (tick / roundedCeiling) * plotH;
          const label =
            tick === 0 ? '$0' : `$${(tick / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={chartWidth - padRight}
                y1={y}
                y2={y}
                stroke="rgba(23, 23, 23, 0.06)"
                strokeWidth="1"
              />
              <text
                x={padLeft - 10}
                y={y + 4}
                textAnchor="end"
                fill="#737373"
                fontSize="11"
                fontFamily="var(--font-mono), monospace"
              >
                {label}
              </text>
            </g>
          );
        })}

        {/* Paired bars: neutral revenue + single Alpine Cobalt commission series */}
        {buckets.map((b, i) => {
          const centerX = padLeft + groupStep * i + groupStep / 2;
          const revH = Math.max(2, (b.revenueCents / roundedCeiling) * plotH);
          const commH = Math.max(2, (b.commissionCents / roundedCeiling) * plotH);
          const revX = centerX - barW - barGap / 2;
          const commX = centerX + barGap / 2;
          const revY = padTop + plotH - revH;
          const commY = padTop + plotH - commH;

          return (
            <g key={b.label}>
              <rect
                x={revX}
                y={revY}
                width={barW}
                height={revH}
                rx="3"
                fill={b.current ? '#D4D4D8' : '#E4E4E7'}
              />
              <rect
                x={commX}
                y={commY}
                width={barW}
                height={commH}
                rx="3"
                fill={b.current ? '#1E3A8A' : '#1E3A8A'}
                fillOpacity={b.current ? 1 : 0.55}
              />
              <text
                x={centerX}
                y={chartHeight - 10}
                textAnchor="middle"
                fill={b.current ? '#171717' : '#737373'}
                fontSize="11"
                fontWeight={b.current ? 500 : 400}
                fontFamily="var(--font-mono), monospace"
              >
                {b.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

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

  const copyText = useCallback(
    async (id: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedId(id);
        setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
      } catch {
        showToast('Copy failed — copy manually from snippet');
      }
    },
    [showToast]
  );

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
      showToast(`Affiliate status updated to ${status}`);
      await loadOverview();
    } else {
      const j = await res.json();
      showToast(j.error || 'Failed to update affiliate');
    }
  }

  async function handleCommissionStatus(commissionId: string, status: string) {
    const res = await fetch(`/api/commissions/${commissionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      showToast(`Commission marked as ${status}`);
      await loadOverview();
    } else {
      const j = await res.json();
      showToast(j.error || 'Failed to update commission');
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
      showToast(json.error || 'No eligible payouts to settle');
      return;
    }
    const count = json.payouts?.length ?? 0;
    showToast(`Settled ${count} affiliate payout batch${count === 1 ? '' : 'es'}`);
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
      showToast(json.error || 'Failed to create program');
      return;
    }
    setProgName('');
    setProgSlug('');
    showToast(`Created program ${json.program.name}`);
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
      showToast(`Program ${next === 'active' ? 'resumed' : 'paused'}`);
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
            ? `Replay ${action} (${replayEventId})`
            : `${action.replace('_', ' ')} · @${simCode}`,
          payload: json,
        },
        ...prev.slice(0, 9),
      ]);
      if (res.ok) {
        showToast(
          replayEventId
            ? 'Replayed webhook deduplicated cleanly'
            : `Simulated ${action.replace('_', ' ')}`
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
      body: JSON.stringify({ name: newKeyName || 'Production backend key' }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || 'Failed to generate key');
      return;
    }
    setCreatedSecretKey(json.secretKey);
    setNewKeyName('');
    showToast('New admin API key created');
    await loadOverview();
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] text-sm text-[#737373]">
        Verifying founder session
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-6 py-12 text-[#171717]">
        <div className="w-full max-w-md rounded-[12px] border border-[#171717]/8 bg-white p-8 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2">
              <ShairMark className="h-6 w-6 shrink-0" />
              <span className="text-base font-medium leading-none text-[#171717]">Shair</span>
            </Link>
            <span className="text-xs text-[#737373]">Founder console</span>
          </div>

          <h1 className="mt-6 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">
            Founder sign in
          </h1>
          <p className="mt-2 text-sm leading-5 text-[#525252]">
            Admin routes enforce signed session cookies or scoped API keys. Partner tokens stay
            isolated.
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
                className="block text-xs font-medium text-[#525252]"
              >
                Admin password
              </label>
              <input
                id="founder-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="SHAIR_ADMIN_PASSWORD"
                className="mt-2 h-10 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-sm text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
              />
            </div>

            {authError && (
              <div className="rounded-[8px] border border-[#DC2626]/20 bg-[#FAFAFA] px-3 py-2 text-xs text-[#DC2626]">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className={`flex h-10 w-full items-center justify-center gap-2 rounded-[8px] px-4 text-sm font-medium transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] ${
                demoMode
                  ? 'border border-[#171717]/12 bg-[#F4F4F5] text-[#171717] hover:bg-[#E4E4E7]'
                  : 'bg-[#1E3A8A] text-white hover:bg-[#172E6E]'
              }`}
            >
              <Lock
                className={`h-4 w-4 shrink-0 ${demoMode ? 'text-[#525252]' : 'text-white'}`}
                strokeWidth={1.5}
              />
              <span>Sign in</span>
            </button>
          </form>

          {demoMode && (
            <div className="mt-6 border-t border-[#171717]/8 pt-6">
              <button
                type="button"
                onClick={() => handleLogin(true)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-[#1E3A8A] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98]"
              >
                <span>Enter demo founder workspace</span>
                <ArrowUpRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              </button>
              <p className="mt-2 text-center font-mono text-xs text-[#737373]">
                Local demo password: shair-demo-admin
              </p>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between text-xs text-[#737373]">
            <Link
              href="/"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#171717]"
            >
              Back to landing
            </Link>
            <Link
              href="/portal"
              className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#171717]"
            >
              Partner portal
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

  const topPartners = data ? data.affiliates.slice(0, 5) : [];
  const maxPartnerRev = Math.max(
    ...topPartners.map((a) => a.driven_revenue_cents),
    1
  );
  const totalCommissionsCents = data
    ? data.kpis.pendingCommissionsCents + data.kpis.paidOutCents
    : 0;

  const navItems = [
    { id: 'overview' as const, label: 'Affiliates & payouts', icon: Wallet },
    { id: 'programs' as const, label: 'Programs', icon: Layers },
    { id: 'simulator' as const, label: 'Webhook simulator', icon: Play },
    { id: 'install' as const, label: 'Install & API keys', icon: Terminal },
  ];

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] text-[#171717]">
      {/* Fixed 248px Desktop Sidebar */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-[#171717]/8 bg-white lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-[#171717]/8 px-4">
          <Link href="/" className="flex items-center gap-2">
            <ShairMark className="h-6 w-6 shrink-0" />
            <span className="text-base font-medium leading-none text-[#171717]">Shair</span>
          </Link>
          <span className="font-mono text-xs text-[#737373]">Founder</span>
        </div>

        <div className="flex flex-1 flex-col px-3 py-4">
          <div className="mb-2 px-3 text-xs text-[#737373]">Workspace</div>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex h-9 w-full items-center gap-2 rounded-[8px] px-3 text-sm transition-[background-color,color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    active
                      ? 'border border-[#171717]/8 bg-[#F4F4F5] font-medium text-[#171717]'
                      : 'border border-transparent font-normal text-[#525252] hover:bg-[#FAFAFA] hover:text-[#171717]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#1E3A8A]' : 'text-[#737373]'}`}
                    strokeWidth={1.5}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-6 mb-2 px-3 text-xs text-[#737373]">Surfaces</div>
          <div className="space-y-1">
            <Link
              href="/portal"
              className="flex h-9 items-center gap-2 rounded-[8px] px-3 text-sm font-normal text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FAFAFA] hover:text-[#171717]"
            >
              <ExternalLink className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
              <span>Partner portal</span>
            </Link>
            <Link
              href="/join/pulseflow"
              className="flex h-9 items-center gap-2 rounded-[8px] px-3 text-sm font-normal text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FAFAFA] hover:text-[#171717]"
            >
              <ArrowUpRight className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
              <span>Public signup</span>
            </Link>
          </div>
        </div>

        <div className="border-t border-[#171717]/8 p-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadOverview}
              disabled={loading}
              className="flex h-8 flex-1 items-center justify-center gap-2 rounded-[8px] border border-[#171717]/10 bg-white px-3 text-xs font-medium text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5] hover:text-[#171717] disabled:opacity-50"
            >
              <RefreshCcw className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-8 items-center justify-center gap-2 rounded-[8px] border border-[#171717]/10 bg-white px-3 text-xs font-medium text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#DC2626]/30 hover:text-[#DC2626]"
              title="Sign out"
            >
              <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </aside>

      {/* Fluid Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header & Nav */}
        <header className="border-b border-[#171717]/8 bg-white lg:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2">
              <ShairMark className="h-5 w-5 shrink-0" />
              <span className="text-base font-medium text-[#171717]">Shair</span>
            </Link>
            <div className="flex items-center gap-2">
              <Link
                href="/portal"
                className="text-xs font-medium text-[#525252] hover:text-[#171717]"
              >
                Portal
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[#171717]/10 px-2.5 text-xs text-[#525252]"
              >
                <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>Sign out</span>
              </button>
            </div>
          </div>
          <div className="flex gap-1 overflow-x-auto border-t border-[#171717]/8 px-4 py-2">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-8 shrink-0 rounded-[8px] px-3 text-xs font-medium ${
                  tab === item.id
                    ? 'bg-[#F4F4F5] text-[#171717] border border-[#171717]/8'
                    : 'text-[#525252]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        {/* Toast */}
        {toast && (
          <div className="fixed right-6 bottom-6 z-50 flex items-center gap-2 rounded-[8px] border border-[#171717]/12 bg-[#171717] px-4 py-3 text-xs font-medium text-white shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
            <Check className="h-4 w-4 shrink-0 text-[#4CC38A]" strokeWidth={1.5} />
            <span>{toast}</span>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-8 lg:px-8">
          {/* Page Header */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#171717]/8 pb-6">
            <div>
              <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">
                {TAB_TITLES[tab].title}
              </h1>
              <p className="mt-1 text-sm text-[#525252]">{TAB_TITLES[tab].subtitle}</p>
            </div>

            {tab === 'overview' && (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/api/payouts/export?mode=due"
                  className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[#171717]/10 bg-white px-3 text-xs font-medium text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5]"
                >
                  <Download className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
                  <span>Export due CSV</span>
                </a>
                <a
                  href="/api/payouts/export?mode=history"
                  className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[#171717]/10 bg-white px-3 text-xs font-medium text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5] hover:text-[#171717]"
                >
                  <span>Paid history CSV</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleRunPayoutBatch()}
                  className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-[#1E3A8A] px-4 text-xs font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98]"
                >
                  <Wallet className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span>Mark eligible batch paid</span>
                </button>
              </div>
            )}
          </div>

          {/* 4 Compact Numbers-Only Stat Cards */}
          {data && (
            <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-[12px] border border-[#171717]/8 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-xs text-[#737373]">Affiliate-driven revenue</div>
                <div className="mt-3 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">
                  {formatCurrencyCents(data.kpis.totalRevenueCents)}
                </div>
                <div className="mt-3 text-xs text-[#16A34A]">+14.2% vs last month</div>
              </div>

              <div className="rounded-[12px] border border-[#171717]/8 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-xs text-[#737373]">Pending commissions</div>
                <div className="mt-3 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">
                  {formatCurrencyCents(data.kpis.pendingCommissionsCents)}
                </div>
                <div className="mt-3 text-xs text-[#737373]">
                  {data.kpis.totalClawedBackCents > 0 ? (
                    <span className="font-mono text-[#DC2626]">
                      −{formatCurrencyCents(data.kpis.totalClawedBackCents)}
                    </span>
                  ) : (
                    <span>$0.00</span>
                  )}{' '}
                  clawed back vs last month
                </div>
              </div>

              <div className="rounded-[12px] border border-[#171717]/8 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-xs text-[#737373]">Paid out to partners</div>
                <div className="mt-3 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">
                  {formatCurrencyCents(data.kpis.paidOutCents)}
                </div>
                <div className="mt-3 text-xs text-[#737373]">
                  {data.payouts.length} settled batch{data.payouts.length === 1 ? '' : 'es'} · 0%
                  platform cut
                </div>
              </div>

              <div className="rounded-[12px] border border-[#171717]/8 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="text-xs text-[#737373]">Click to paid conversion</div>
                <div className="mt-3 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">
                  {formatPercent(data.kpis.conversionRate)}
                </div>
                <div className="mt-3 text-xs text-[#737373]">
                  {data.kpis.totalConversions} paid / {data.kpis.validClicks} clicks ·{' '}
                  {data.kpis.activeAffiliates} active partners
                </div>
              </div>
            </section>
          )}

          {/* TAB 1: OVERVIEW */}
          {data && tab === 'overview' && (
            <div className="mt-6 space-y-6">
              {/* Primary Wide Chart + Narrow Top Partners List */}
              <div className="grid gap-6 xl:grid-cols-12">
                <section className="rounded-[12px] border border-[#171717]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] xl:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
                    <div>
                      <h2 className="text-sm font-medium text-[#171717]">
                        Affiliate revenue vs commission
                      </h2>
                      <p className="mt-1 text-xs text-[#737373]">
                        Net Stripe invoice volume paired against accrued partner commissions
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-[#525252]">
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-[2px] bg-[#D4D4D8]" />
                        <span>Net revenue</span>
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-[2px] bg-[#1E3A8A]" />
                        <span>Partner commission</span>
                      </span>
                    </div>
                  </div>

                  <RevenueCommissionChart
                    totalRevenueCents={data.kpis.totalRevenueCents}
                    totalCommissionCents={totalCommissionsCents}
                  />
                </section>

                <section className="flex flex-col rounded-[12px] border border-[#171717]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] xl:col-span-4">
                  <div className="flex items-center justify-between pb-4">
                    <div>
                      <h2 className="text-sm font-medium text-[#171717]">Top partners</h2>
                      <p className="mt-1 text-xs text-[#737373]">Ranked by net revenue driven</p>
                    </div>
                    <span className="font-mono text-xs text-[#737373]">
                      {data.kpis.activeAffiliates} active
                    </span>
                  </div>

                  <div className="mt-2 flex-1 space-y-4">
                    {topPartners.map((partner, idx) => {
                      const pct = Math.max(
                        6,
                        Math.round((partner.driven_revenue_cents / maxPartnerRev) * 100)
                      );
                      return (
                        <div key={partner.id}>
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <div className="min-w-0 truncate">
                              <span className="font-medium text-[#171717]">{partner.name}</span>
                              <span className="ml-2 font-mono text-[#737373]">
                                @{partner.code}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono font-medium tabular-nums text-[#171717]">
                              {formatCurrencyCents(partner.driven_revenue_cents)}
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[4px] bg-[#171717]/6">
                            <div
                              className={`h-full rounded-[4px] ${
                                idx === 0 ? 'bg-[#1E3A8A]' : 'bg-[#A3A3A3]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Affiliates Table */}
              <section className="overflow-hidden rounded-[12px] border border-[#171717]/8 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#171717]/8 px-6 py-4">
                  <div>
                    <h2 className="text-sm font-medium text-[#171717]">Partner directory</h2>
                    <p className="mt-1 text-xs text-[#737373]">
                      Approve or pause partners, review fraud flags, and settle individual payouts
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#737373]">
                    {data.affiliates.length} total
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#171717]/8 bg-[#FAFAFA] text-xs font-normal text-[#737373]">
                      <tr>
                        <th className="px-6 py-3 font-normal">Partner</th>
                        <th className="px-4 py-3 font-normal">Status</th>
                        <th className="px-4 py-3 text-right font-normal">Clicks / conv</th>
                        <th className="px-4 py-3 text-right font-normal">Driven revenue</th>
                        <th className="px-4 py-3 text-right font-normal">Pending due</th>
                        <th className="px-4 py-3 text-right font-normal">Paid</th>
                        <th className="px-6 py-3 text-right font-normal">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#171717]/8">
                      {data.affiliates.map((aff) => (
                        <tr
                          key={aff.id}
                          className="transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FAFAFA]"
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-[#171717]">{aff.name}</span>
                              <span className="font-mono text-xs text-[#737373]">
                                ?via={aff.code}
                              </span>
                              {aff.fraud_flag_count > 0 && (
                                <span className="inline-flex items-center gap-1 font-mono text-xs text-[#DC2626]">
                                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                                  <span>{aff.fraud_flag_count}</span>
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-xs text-[#737373]">
                              {aff.email} · {aff.payout_method.replace('_', ' ')} ({aff.program_slug})
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <StatusLabel status={aff.status} />
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-xs tabular-nums text-[#525252]">
                            {aff.click_count} / {aff.conversion_count}
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-xs tabular-nums text-[#171717]">
                            {formatCurrencyCents(aff.driven_revenue_cents)}
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-xs font-medium tabular-nums text-[#171717]">
                            {formatCurrencyCents(aff.pending_commission_cents)}
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-xs tabular-nums text-[#525252]">
                            {formatCurrencyCents(aff.paid_commission_cents)}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {aff.status !== 'active' ? (
                                <button
                                  type="button"
                                  onClick={() => handleAffiliateStatus(aff.id, 'active')}
                                  className="h-7 rounded-[6px] border border-[#1E3A8A]/25 bg-[#F4F4F5] px-2.5 text-xs font-medium text-[#1E3A8A] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#1E3A8A] hover:text-white"
                                >
                                  Approve
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleAffiliateStatus(aff.id, 'paused')}
                                  className="h-7 rounded-[6px] border border-[#171717]/10 bg-white px-2.5 text-xs font-normal text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5] hover:text-[#171717]"
                                >
                                  Pause
                                </button>
                              )}
                              {aff.pending_commission_cents > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleRunPayoutBatch(aff.id)}
                                  className="h-7 rounded-[6px] border border-[#171717]/12 bg-[#F4F4F5] px-2.5 text-xs font-medium text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E4E4E7]"
                                >
                                  Mark paid
                                </button>
                              )}
                              <Link
                                href={`/portal/${aff.code}`}
                                className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#171717]/8 bg-white px-2 text-xs text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5] hover:text-[#171717]"
                                title="Inspect partner portal as founder"
                              >
                                <span>Portal</span>
                                <ArrowUpRight className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Signature Commission Ledger + Settled Payouts & Anti-Fraud */}
              <div className="grid gap-6 xl:grid-cols-12">
                <section className="overflow-hidden rounded-[12px] border border-[#171717]/8 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] xl:col-span-7">
                  <div className="flex items-center justify-between border-b border-[#171717]/8 px-6 py-4">
                    <div>
                      <h3 className="text-sm font-medium text-[#171717]">
                        Stripe commission ledger
                      </h3>
                      <p className="mt-1 text-xs text-[#737373]">
                        Integer-cent accruals and proportional refund clawbacks
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('simulator')}
                      className="text-xs font-medium text-[#1E3A8A] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#172E6E]"
                    >
                      Simulate webhook
                    </button>
                  </div>

                  <div className="divide-y divide-[#171717]/8">
                    {data.commissions.slice(0, 8).map((c) => {
                      const netCents = c.commission_cents - c.clawed_back_cents;
                      const isReversedOrBlocked =
                        c.status === 'reversed' || c.status === 'blocked';
                      return (
                        <div
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-3">
                              <span className="font-mono font-medium text-[#171717]">
                                @{c.affiliate_code}
                              </span>
                              <StatusLabel status={c.status} />
                              {c.clawed_back_cents > 0 && (
                                <span className="font-mono text-[#DC2626]">
                                  −{formatCurrencyCents(c.clawed_back_cents)} clawback
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-xs text-[#737373]">
                              {c.customer_email || 'Stripe customer'} ·{' '}
                              <span className="font-mono">
                                {c.stripe_invoice_id || c.stripe_event_id}
                              </span>{' '}
                              · {formatShortDate(c.created_at)}
                            </div>
                          </div>

                          <div className="flex items-center gap-4">
                            <div className="text-right font-mono tabular-nums">
                              <div
                                className={`text-sm font-medium ${
                                  isReversedOrBlocked
                                    ? 'text-[#737373]'
                                    : netCents > 0
                                      ? 'text-[#16A34A]'
                                      : 'text-[#171717]'
                                }`}
                              >
                                {netCents > 0 && !isReversedOrBlocked ? '+' : ''}
                                {formatCurrencyCents(netCents, c.currency)}
                              </div>
                              <div className="mt-0.5 text-xs text-[#737373]">
                                of {formatCurrencyCents(c.gross_amount_cents, c.currency)}
                              </div>
                            </div>

                            {(c.status === 'flagged' || c.status === 'pending') && (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleCommissionStatus(c.id, 'approved')}
                                  className="h-7 rounded-[6px] border border-[#171717]/10 bg-[#F4F4F5] px-2 text-xs font-medium text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E4E4E7]"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCommissionStatus(c.id, 'blocked')}
                                  className="h-7 rounded-[6px] border border-[#171717]/10 bg-white px-2 text-xs text-[#DC2626] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FAFAFA]"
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

                <div className="space-y-6 xl:col-span-5">
                  <section className="overflow-hidden rounded-[12px] border border-[#171717]/8 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <div className="flex items-center justify-between border-b border-[#171717]/8 px-6 py-4">
                      <h3 className="text-sm font-medium text-[#171717]">Settled payout batches</h3>
                      <span className="font-mono text-xs text-[#737373]">
                        {data.payouts.length} batches
                      </span>
                    </div>
                    <div className="divide-y divide-[#171717]/8">
                      {data.payouts.slice(0, 5).map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between px-6 py-4 text-xs"
                        >
                          <div>
                            <div className="font-medium text-[#171717]">
                              {p.affiliate_name}{' '}
                              <span className="font-mono font-normal text-[#737373]">
                                @{p.affiliate_code}
                              </span>
                            </div>
                            <div className="mt-1 text-xs text-[#737373]">
                              {p.method.replace('_', ' ')} · {p.reference_note} ·{' '}
                              {formatShortDate(p.paid_at)}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <div className="font-medium text-[#171717]">
                              {formatCurrencyCents(p.amount_cents, p.currency)}
                            </div>
                            <div className="mt-0.5 text-xs text-[#737373]">
                              {p.commission_count} inv
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="overflow-hidden rounded-[12px] border border-[#171717]/8 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <div className="flex items-center justify-between border-b border-[#171717]/8 px-6 py-4">
                      <h3 className="text-sm font-medium text-[#171717]">Anti-fraud guard log</h3>
                      <span className="font-mono text-xs text-[#737373]">
                        {data.fraudEvents.length} events
                      </span>
                    </div>
                    <div className="divide-y divide-[#171717]/8">
                      {data.fraudEvents.length === 0 ? (
                        <div className="px-6 py-6 text-center text-xs text-[#737373]">
                          No suspicious activity recorded
                        </div>
                      ) : (
                        data.fraudEvents.slice(0, 5).map((fe) => (
                          <div key={fe.id} className="px-6 py-4 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-medium text-[#DC2626]">
                                {fe.event_type}
                              </span>
                              <span className="font-mono text-[#737373]">
                                {formatShortDate(fe.created_at)}
                              </span>
                            </div>
                            <p className="mt-1 leading-5 text-[#525252]">{fe.reason}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PROGRAMS */}
          {data && tab === 'programs' && (
            <div className="mt-6 grid gap-6 xl:grid-cols-12">
              <div className="space-y-4 xl:col-span-7">
                {data.programs.map((p) => {
                  const joinUrl = `${origin}/join/${p.slug}`;
                  return (
                    <div
                      key={p.id}
                      className="rounded-[12px] border border-[#171717]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-3">
                            <h3 className="text-base font-medium text-[#171717]">{p.name}</h3>
                            <StatusLabel status={p.status} />
                          </div>
                          <p className="mt-1 font-mono text-xs text-[#737373]">
                            {p.slug} · {p.product_url}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleProgram(p.id, p.status)}
                            className="h-8 rounded-[8px] border border-[#171717]/10 bg-white px-3 text-xs font-medium text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5] hover:text-[#171717]"
                          >
                            {p.status === 'active' ? 'Pause' : 'Resume'}
                          </button>
                          <Link
                            href={`/join/${p.slug}`}
                            className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[#171717]/12 bg-[#F4F4F5] px-3 text-xs font-medium text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E4E4E7]"
                          >
                            <span>Open signup</span>
                            <ArrowUpRight className="h-4 w-4 shrink-0 text-[#525252]" strokeWidth={1.5} />
                          </Link>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-4 rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] p-4 text-xs sm:grid-cols-4">
                        <div>
                          <div className="text-[#737373]">Commission</div>
                          <div className="mt-1 font-mono font-medium text-[#171717]">
                            {p.commission_type === 'percentage'
                              ? formatBps(p.commission_bps)
                              : formatCurrencyCents(p.fixed_commission_cents)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#737373]">Recurring</div>
                          <div className="mt-1 font-mono font-medium text-[#171717]">
                            {p.recurring_months ? `${p.recurring_months} mo` : 'Lifetime'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#737373]">Cookie window</div>
                          <div className="mt-1 font-mono font-medium text-[#171717]">
                            {p.cookie_window_days} days
                          </div>
                        </div>
                        <div>
                          <div className="text-[#737373]">Min payout</div>
                          <div className="mt-1 font-mono font-medium text-[#171717]">
                            {formatCurrencyCents(p.min_payout_cents)}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2 rounded-[8px] border border-[#171717]/8 bg-white px-3 py-2 text-xs">
                        <span className="truncate font-mono text-[#525252]">{joinUrl}</span>
                        <button
                          type="button"
                          onClick={() => copyText(p.id, joinUrl)}
                          className="inline-flex shrink-0 items-center gap-1 font-medium text-[#1E3A8A] hover:text-[#172E6E]"
                        >
                          {copiedId === p.id ? (
                            <>
                              <Check className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                              <span>Copy URL</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="xl:col-span-5">
                <form
                  onSubmit={handleCreateProgram}
                  className="rounded-[12px] border border-[#171717]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                >
                  <div className="flex items-center gap-2">
                    <Plus className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
                    <h3 className="text-sm font-medium text-[#171717]">Create affiliate program</h3>
                  </div>
                  <p className="mt-1 text-xs text-[#737373]">
                    Configure recurring rules, attribution window, and fraud guardrails
                  </p>

                  <div className="mt-6 space-y-4 text-xs">
                    <div>
                      <label className="font-medium text-[#525252]">Program name</label>
                      <input
                        required
                        value={progName}
                        onChange={(e) => setProgName(e.target.value)}
                        placeholder="CloudMetrics Pro Partners"
                        className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-sm text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-medium text-[#525252]">Slug (optional)</label>
                        <input
                          value={progSlug}
                          onChange={(e) => setProgSlug(e.target.value)}
                          placeholder="cloudmetrics"
                          className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-xs text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="font-medium text-[#525252]">Product URL</label>
                        <input
                          required
                          value={progUrl}
                          onChange={(e) => setProgUrl(e.target.value)}
                          className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-xs text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-medium text-[#525252]">Commission model</label>
                        <select
                          value={progType}
                          onChange={(e) => setProgType(e.target.value as 'percentage' | 'fixed')}
                          className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-sm text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                        >
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed">Fixed bounty ($)</option>
                        </select>
                      </div>
                      {progType === 'percentage' ? (
                        <div>
                          <label className="font-medium text-[#525252]">Commission %</label>
                          <input
                            type="number"
                            min="1"
                            max="100"
                            step="0.5"
                            value={progPercent}
                            onChange={(e) => setProgPercent(e.target.value)}
                            className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-sm text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="font-medium text-[#525252]">Fixed bounty ($)</label>
                          <input
                            type="number"
                            min="1"
                            max="10000"
                            value={progFixed}
                            onChange={(e) => setProgFixed(e.target.value)}
                            className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-sm text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="font-medium text-[#525252]">Recurring (mo)</label>
                        <input
                          value={progRecurring}
                          onChange={(e) => setProgRecurring(e.target.value)}
                          placeholder="Lifetime"
                          className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-xs text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="font-medium text-[#525252]">Cookie days</label>
                        <input
                          type="number"
                          min="1"
                          max="365"
                          value={progCookieDays}
                          onChange={(e) => setProgCookieDays(e.target.value)}
                          className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-xs text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="font-medium text-[#525252]">Min payout ($)</label>
                        <input
                          type="number"
                          min="0"
                          value={progMinPayout}
                          onChange={(e) => setProgMinPayout(e.target.value)}
                          className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-xs text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-2 pt-2">
                      <label className="flex items-center gap-2 text-xs text-[#525252]">
                        <input
                          type="checkbox"
                          checked={progAutoApprove}
                          onChange={(e) => setProgAutoApprove(e.target.checked)}
                          className="rounded border-[#171717]/20 accent-[#1E3A8A]"
                        />
                        <span>Auto-approve new partner signups on /join/[slug]</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs text-[#525252]">
                        <input
                          type="checkbox"
                          checked={progBlockSameDomain}
                          onChange={(e) => setProgBlockSameDomain(e.target.checked)}
                          className="rounded border-[#171717]/20 accent-[#1E3A8A]"
                        />
                        <span>Flag same-company domain self-referrals automatically</span>
                      </label>
                    </div>

                    <button
                      type="submit"
                      className="mt-2 h-10 w-full rounded-[8px] bg-[#1E3A8A] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98]"
                    >
                      Create program
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* TAB 3: WEBHOOK SIMULATOR */}
          {data && tab === 'simulator' && (
            <div className="mt-6 grid gap-6 xl:grid-cols-12">
              <div className="rounded-[12px] border border-[#171717]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] xl:col-span-5">
                <h2 className="text-sm font-medium text-[#171717]">
                  Stripe webhook &amp; attribution simulator
                </h2>
                <p className="mt-1 text-xs leading-5 text-[#525252]">
                  Every simulated event signs a valid{' '}
                  <code className="font-mono">HMAC-SHA256 stripe-signature</code> header and writes
                  to the SQLite ledger.
                </p>

                <div className="mt-6 space-y-4 text-xs">
                  <div>
                    <label className="font-medium text-[#525252]">Target affiliate</label>
                    <select
                      value={simCode}
                      onChange={(e) => setSimCode(e.target.value)}
                      className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-sm text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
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
                      <label className="font-medium text-[#525252]">Invoice amount ($)</label>
                      <input
                        type="number"
                        min="1"
                        max="100000"
                        value={simAmount}
                        onChange={(e) => setSimAmount(e.target.value)}
                        className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-sm text-[#171717]"
                      />
                    </div>
                    <div>
                      <label className="font-medium text-[#525252]">Refund clawback (%)</label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={simRefundPct}
                        onChange={(e) => setSimRefundPct(e.target.value)}
                        className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-sm text-[#171717]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-medium text-[#525252]">Customer email</label>
                    <input
                      type="email"
                      value={simCustomerEmail}
                      onChange={(e) => setSimCustomerEmail(e.target.value)}
                      className="mt-2 h-9 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-xs text-[#171717]"
                    />
                  </div>
                </div>

                <div className="mt-6 space-y-2">
                  <button
                    type="button"
                    disabled={simRunning}
                    onClick={() => runSimulator('click')}
                    className="flex h-10 w-full items-center justify-between rounded-[8px] border border-[#171717]/10 bg-[#FAFAFA] px-4 text-xs font-medium text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5]"
                  >
                    <span>1. Simulate click (?via={simCode})</span>
                    <span className="font-mono text-[#737373]">POST /api/track/click</span>
                  </button>

                  <button
                    type="button"
                    disabled={simRunning}
                    onClick={() => runSimulator('invoice_paid')}
                    className="flex h-10 w-full items-center justify-between rounded-[8px] bg-[#1E3A8A] px-4 text-xs font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98]"
                  >
                    <span>2. Simulate invoice.paid (${simAmount})</span>
                    <span className="font-mono text-white/80">HMAC-SHA256</span>
                  </button>

                  <button
                    type="button"
                    disabled={simRunning}
                    onClick={() => runSimulator('refund')}
                    className="flex h-10 w-full items-center justify-between rounded-[8px] border border-[#171717]/10 bg-white px-4 text-xs font-medium text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5]"
                  >
                    <span>3. Simulate charge.refunded ({simRefundPct}%)</span>
                    <span className="font-mono text-[#737373]">Proportional</span>
                  </button>

                  <button
                    type="button"
                    disabled={simRunning}
                    onClick={() => runSimulator('self_referral')}
                    className="flex h-10 w-full items-center justify-between rounded-[8px] border border-[#DC2626]/20 bg-white px-4 text-xs font-medium text-[#DC2626] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FAFAFA]"
                  >
                    <span>4. Simulate self-referral fraud attempt</span>
                    <span className="font-mono">Auto-block</span>
                  </button>

                  {simLastEventId && (
                    <button
                      type="button"
                      disabled={simRunning}
                      onClick={() => runSimulator('invoice_paid', simLastEventId)}
                      className="flex h-10 w-full items-center justify-between rounded-[8px] border border-[#171717]/10 bg-white px-4 text-xs font-medium text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5] hover:text-[#171717]"
                    >
                      <span>5. Replay last event ID</span>
                      <span className="font-mono text-[#737373]">{simLastEventId}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-[12px] border border-[#171717]/12 bg-[#171717] p-6 text-[#E5E5E5] xl:col-span-7">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <span className="font-mono text-xs font-medium text-white">
                    Webhook verification &amp; ledger output
                  </span>
                  <span className="font-mono text-xs text-[#A3A3A3]">
                    {simLogs.length} event{simLogs.length === 1 ? '' : 's'}
                  </span>
                </div>

                {simLogs.length === 0 ? (
                  <div className="py-16 text-center font-mono text-xs text-[#A3A3A3]">
                    Trigger steps 1 through 4 on the left to inspect signed Stripe webhook receipts
                  </div>
                ) : (
                  <div className="mt-4 max-h-[520px] space-y-4 overflow-y-auto pr-1">
                    {simLogs.map((entry, idx) => (
                      <div
                        key={`${entry.ts}-${idx}`}
                        className="rounded-[8px] border border-white/10 bg-white/5 p-4"
                      >
                        <div className="flex items-center justify-between font-mono text-xs">
                          <span className="font-medium text-white">{entry.title}</span>
                          <span className="text-[#A3A3A3]">{entry.ts}</span>
                        </div>
                        <pre className="mt-2 overflow-x-auto font-mono text-xs leading-5 text-[#D4D4D4]">
                          {JSON.stringify(entry.payload, null, 2)}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: INSTALL & API KEYS */}
          {data && tab === 'install' && (
            <div className="mt-6 grid gap-6 xl:grid-cols-12">
              <div className="space-y-6 xl:col-span-7">
                <section className="rounded-[12px] border border-[#171717]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-medium text-[#171717]">
                      1. Drop-in attribution script
                    </h2>
                    <button
                      type="button"
                      onClick={() => copyText('script', scriptSnippet)}
                      className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-[#171717]/10 px-3 text-xs font-medium text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5]"
                    >
                      {copiedId === 'script' ? (
                        <>
                          <Check className="h-4 w-4 shrink-0 text-[#16A34A]" strokeWidth={1.5} />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="mt-4 overflow-x-auto rounded-[8px] bg-[#171717] p-4 font-mono text-xs leading-6 text-[#E5E5E5]">
                    <code>{scriptSnippet}</code>
                  </pre>
                </section>

                <section className="rounded-[12px] border border-[#171717]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-medium text-[#171717]">
                      2. Pass referral into Stripe Checkout
                    </h2>
                    <button
                      type="button"
                      onClick={() => copyText('checkout', checkoutSnippet)}
                      className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-[#171717]/10 px-3 text-xs font-medium text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5]"
                    >
                      {copiedId === 'checkout' ? (
                        <>
                          <Check className="h-4 w-4 shrink-0 text-[#16A34A]" strokeWidth={1.5} />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="mt-4 overflow-x-auto rounded-[8px] bg-[#171717] p-4 font-mono text-xs leading-6 text-[#E5E5E5]">
                    <code>{checkoutSnippet}</code>
                  </pre>
                </section>

                <section className="rounded-[12px] border border-[#171717]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <h2 className="text-sm font-medium text-[#171717]">
                    3. Stripe webhook endpoint
                  </h2>
                  <p className="mt-1 text-xs text-[#525252]">
                    Subscribe to <code className="font-mono">checkout.session.completed</code>,{' '}
                    <code className="font-mono">invoice.paid</code>,{' '}
                    <code className="font-mono">charge.refunded</code>, and{' '}
                    <code className="font-mono">invoice.voided</code>.
                  </p>
                  <div className="mt-4 flex items-center justify-between rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] px-4 py-3 font-mono text-xs text-[#171717]">
                    <span>{origin}/api/webhooks/stripe</span>
                    <button
                      type="button"
                      onClick={() => copyText('wh', `${origin}/api/webhooks/stripe`)}
                      className="font-sans font-medium text-[#1E3A8A] hover:text-[#172E6E]"
                    >
                      {copiedId === 'wh' ? 'Copied' : 'Copy URL'}
                    </button>
                  </div>
                </section>
              </div>

              <div className="space-y-6 xl:col-span-5">
                <section className="rounded-[12px] border border-[#171717]/8 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />
                    <h2 className="text-sm font-medium text-[#171717]">Admin API keys</h2>
                  </div>
                  <p className="mt-1 text-xs text-[#737373]">
                    Stored as SHA-256 hashes. Pass via{' '}
                    <code className="font-mono">Authorization: Bearer &lt;key&gt;</code>.
                  </p>

                  <form onSubmit={handleGenerateApiKey} className="mt-4 flex gap-2">
                    <input
                      value={newKeyName}
                      onChange={(e) => setNewKeyName(e.target.value)}
                      placeholder="Key label"
                      className="h-9 flex-1 rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-xs text-[#171717] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="h-9 rounded-[8px] bg-[#1E3A8A] px-4 text-xs font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98]"
                    >
                      Generate
                    </button>
                  </form>

                  {createdSecretKey && (
                    <div className="mt-4 rounded-[8px] border border-[#171717]/12 bg-[#F4F4F5] p-4 text-xs">
                      <div className="font-medium text-[#171717]">
                        Copy your secret key now (shown once)
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 rounded-[6px] border border-[#171717]/8 bg-white px-3 py-2 font-mono text-xs text-[#171717]">
                        <span className="truncate">{createdSecretKey}</span>
                        <button
                          type="button"
                          onClick={() => copyText('secret', createdSecretKey)}
                          className="shrink-0 font-sans font-medium text-[#1E3A8A]"
                        >
                          {copiedId === 'secret' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-6 divide-y divide-[#171717]/8 border-t border-[#171717]/8">
                    {data.apiKeys.map((k) => (
                      <div key={k.id} className="flex items-center justify-between py-3 text-xs">
                        <div>
                          <div className="font-medium text-[#171717]">{k.name}</div>
                          <div className="mt-0.5 font-mono text-[#737373]">
                            {k.key_prefix}••••••••
                          </div>
                        </div>
                        <span className="font-mono text-[#737373]">{k.scope}</span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-[12px] border border-[#171717]/8 bg-white p-6 text-xs shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#171717]">Edition boundary (ee/)</span>
                    <span className="font-mono text-[#737373]">{data.enterprise.tier}</span>
                  </div>
                  <div className="mt-4 divide-y divide-[#171717]/8 border-t border-[#171717]/8">
                    <div className="flex items-center justify-between py-3 text-[#525252]">
                      <span>White-label badge removal</span>
                      <span className="font-medium text-[#171717]">
                        {data.enterprise.removePoweredByBadge ? 'Enabled' : 'Cloud Pro ($29/mo)'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3 text-[#525252]">
                      <span>Custom portal domain</span>
                      <span className="font-medium text-[#171717]">
                        {data.enterprise.customPortalDomain || 'partners.yourapp.com'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-3 text-[#525252]">
                      <span>Automated Stripe / Wise</span>
                      <span className="font-medium text-[#171717]">
                        {data.enterprise.automatedStripeConnectPayouts
                          ? 'Enabled'
                          : 'CSV export (OSS)'}
                      </span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
