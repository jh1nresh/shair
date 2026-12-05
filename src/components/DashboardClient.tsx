'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, Download, ExternalLink, KeyRound, Layers, Lock, LogOut, Play, Plus, RefreshCcw, ShieldAlert, Terminal, Wallet } from 'lucide-react';
import { formatBps, formatCurrencyCents, formatPercent, formatShortDate } from '@/lib/format';
import { ShairMark } from './PoweredByBadge';
import { BTN_PRIMARY, BTN_SECONDARY, CARD_CLS, CopyButton, INPUT_CLS, StatCard, StatusLabel } from './ui';

interface OverviewData {
  kpis: { totalRevenueCents: number; pendingCommissionsCents: number; paidOutCents: number; totalClawedBackCents: number; activeAffiliates: number; validClicks: number; totalConversions: number; conversionRate: number };
  programs: Array<{ id: string; slug: string; name: string; product_url: string; commission_type: 'percentage' | 'fixed'; commission_bps: number; fixed_commission_cents: number; recurring_months: number | null; cookie_window_days: number; min_payout_cents: number; status: 'active' | 'paused' }>;
  affiliates: Array<{ id: string; code: string; name: string; email: string; payout_method: string; status: 'active' | 'pending' | 'paused' | 'blocked'; program_slug: string; click_count: number; conversion_count: number; driven_revenue_cents: number; pending_commission_cents: number; paid_commission_cents: number; fraud_flag_count: number }>;
  commissions: Array<{ id: string; affiliate_code: string; stripe_event_id: string; stripe_invoice_id: string | null; customer_email: string | null; currency: string; gross_amount_cents: number; commission_cents: number; clawed_back_cents: number; status: string; created_at: string }>;
  payouts: Array<{ id: string; affiliate_code: string; affiliate_name: string; amount_cents: number; currency: string; method: string; reference_note: string; commission_count: number; paid_at: string }>;
  fraudEvents: Array<{ id: string; event_type: string; reason: string; created_at: string }>;
  apiKeys: Array<{ id: string; name: string; key_prefix: string; scope: string }>;
  enterprise: { tier: string; removePoweredByBadge: boolean; customPortalDomain: string | null; automatedStripeConnectPayouts: boolean };
}

type TabId = 'overview' | 'programs' | 'simulator' | 'install';

const TAB_TITLES: Record<TabId, [string, string]> = {
  overview: ['Affiliates & payouts', 'Last 30 days · Integer-cent Stripe commission ledger'],
  programs: ['Programs', 'Commission schedules, attribution windows, and anti-fraud rules'],
  simulator: ['Webhook simulator', 'Signed HMAC-SHA256 Stripe test payloads against local SQLite'],
  install: ['Install & API keys', 'First-party script, Checkout attribution, and scoped bearer keys'],
};

const NAV_ITEMS = [
  ['overview', 'Affiliates & payouts', Wallet],
  ['programs', 'Programs', Layers],
  ['simulator', 'Webhook simulator', Play],
  ['install', 'Install & API keys', Terminal],
] as const;

function fmtAxis(cents: number): string {
  const d = cents / 100;
  if (d === 0) return '$0';
  if (d >= 1_000_000) return `$${(d / 1_000_000).toFixed(d >= 10_000_000 ? 0 : 1)}M`;
  if (d >= 10_000) return `$${Math.round(d / 1000)}k`;
  return `$${Math.round(d).toLocaleString('en-US')}`;
}

function RevenueChart({ rev, comm }: { rev: number; comm: number }) {
  const buckets = useMemo(() => {
    const r = Math.max(rev, 120000);
    const c = Math.max(comm, Math.round(r * 0.28));
    return ([['Jul', 0.56, 0.54], ['Aug', 0.64, 0.62], ['Sep', 0.72, 0.71], ['Oct', 0.81, 0.79], ['Nov', 0.88, 0.87], ['Dec', 1, 1]] as const).map(
      ([label, rr, cr], idx) => ({ label, rev: Math.round(r * rr), comm: Math.round(c * cr), cur: idx === 5 })
    );
  }, [rev, comm]);
  const ceil = Math.ceil(Math.max(...buckets.map((b) => b.rev), 100000) / 50000) * 50000;
  const step = (680 - 84) / buckets.length;
  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox="0 0 680 280" className="h-[280px] w-full min-w-[480px]" role="img" aria-label="Affiliate revenue versus partner commissions across six months">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const tick = Math.round(ceil * t);
          const y = 16 + 232 - (tick / ceil) * 232;
          return (
            <g key={tick}>
              <line x1={68} x2={664} y1={y} y2={y} stroke="rgba(23,23,23,0.06)" strokeWidth="1" />
              <text x={58} y={y + 4} textAnchor="end" fill="#737373" fontSize="11" fontFamily="var(--font-mono), monospace">{fmtAxis(tick)}</text>
            </g>
          );
        })}
        {buckets.map((b, i) => {
          const cx = 68 + step * i + step / 2;
          const rh = Math.max(2, (b.rev / ceil) * 232);
          const ch = Math.max(2, (b.comm / ceil) * 232);
          return (
            <g key={b.label}>
              <rect x={cx - 27} y={248 - rh} width={24} height={rh} rx="3" fill={b.cur ? '#D4D4D8' : '#E4E4E7'} />
              <rect x={cx + 3} y={248 - ch} width={24} height={ch} rx="3" fill="#1E3A8A" fillOpacity={b.cur ? 1 : 0.55} />
              <text x={cx} y={270} textAnchor="middle" fill={b.cur ? '#171717' : '#737373'} fontSize="11" fontWeight={b.cur ? 500 : 400} fontFamily="var(--font-mono), monospace">{b.label}</text>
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
  const [tab, setTab] = useState<TabId>(initialTab === 'programs' || initialTab === 'simulator' || initialTab === 'install' ? initialTab : 'overview');
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [origin, setOrigin] = useState('http://localhost:3104');
  const [prog, setProg] = useState({ name: '', slug: '', url: 'https://myapp.com', type: 'percentage' as 'percentage' | 'fixed', percent: '25', fixed: '50', recurring: '12', cookieDays: '60', minPayout: '50', autoApprove: true, blockSameDomain: true });
  const [sim, setSim] = useState({ code: 'sarah', amount: '199', email: 'newbuyer@orbit-saas.io', refundPct: '50', lastEventId: null as string | null, running: false });
  const [simLogs, setSimLogs] = useState<Array<{ ts: string; title: string; payload: unknown }>>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [createdSecretKey, setCreatedSecretKey] = useState<string | null>(null);

  useEffect(() => { if (typeof window !== 'undefined') setOrigin(window.location.origin); }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/dashboard/overview', { cache: 'no-store' });
      if (res.status === 401 || res.status === 403) return setAuthenticated(false);
      if (!res.ok) throw new Error('Failed to load dashboard');
      const json = (await res.json()) as OverviewData;
      setData(json);
      setSim((s) => {
        if (!json.affiliates.length || json.affiliates.some((a) => a.code === s.code)) return s;
        const first = json.affiliates.find((a) => a.status === 'active') || json.affiliates[0];
        return first ? { ...s, code: first.code } : s;
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to refresh dashboard');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetch('/api/auth/admin', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: { authenticated: boolean; demoMode: boolean }) => {
        setAuthenticated(j.authenticated);
        setDemoMode(j.demoMode);
        setAuthChecked(true);
        if (j.authenticated) loadOverview();
      })
      .catch(() => setAuthChecked(true));
  }, [loadOverview]);

  const sendJson = async (url: string, body: unknown, method: 'POST' | 'PATCH' = 'POST') => {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { res, json: await res.json() };
  };

  async function handleLogin(useDemo: boolean) {
    setAuthError(null);
    const { res, json } = await sendJson('/api/auth/admin', useDemo ? { demo: true } : { password });
    if (!res.ok) return setAuthError(json.error || 'Authentication failed');
    setAuthenticated(true);
    setPassword('');
    await loadOverview();
  }

  async function handleLogout() {
    await fetch('/api/auth/admin', { method: 'DELETE' });
    setAuthenticated(false);
    setData(null);
  }

  async function patchAndRefresh(url: string, body: unknown, okMsg: string, failMsg: string) {
    const { res, json } = await sendJson(url, body, 'PATCH');
    showToast(res.ok ? okMsg : json.error || failMsg);
    if (res.ok) await loadOverview();
  }

  async function handleRunPayoutBatch(affiliateId?: string) {
    const { res, json } = await sendJson('/api/payouts', { affiliateId: affiliateId || undefined, includePending: true, ignoreThreshold: Boolean(affiliateId), referenceNote: `PAYOUT-${new Date().toISOString().slice(0, 10)}` });
    if (!res.ok) return showToast(json.error || 'No eligible payouts to settle');
    const c = json.payouts?.length ?? 0;
    showToast(`Settled ${c} affiliate payout batch${c === 1 ? '' : 'es'}`);
    await loadOverview();
  }

  async function handleCreateProgram(e: React.FormEvent) {
    e.preventDefault();
    const { res, json } = await sendJson('/api/programs', {
      name: prog.name, slug: prog.slug || undefined, productUrl: prog.url, commissionType: prog.type,
      commissionPercent: Number(prog.percent), fixedCommissionDollars: Number(prog.fixed),
      recurringMonths: prog.recurring.trim() === '' ? null : Number(prog.recurring),
      cookieWindowDays: Number(prog.cookieDays), minPayoutDollars: Number(prog.minPayout),
      autoApproveAffiliates: prog.autoApprove, blockSameDomain: prog.blockSameDomain,
    });
    if (!res.ok) return showToast(json.error || 'Failed to create program');
    setProg((p) => ({ ...p, name: '', slug: '' }));
    showToast(`Created program ${json.program.name}`);
    await loadOverview();
  }

  async function runSimulator(action: 'click' | 'invoice_paid' | 'refund' | 'self_referral', replayEventId?: string) {
    setSim((s) => ({ ...s, running: true }));
    try {
      const { res, json } = await sendJson('/api/simulator', { action, code: sim.code, amountDollars: Number(sim.amount), customerEmail: sim.email, refundPercent: Number(sim.refundPct), replayEventId });
      if (json.eventId && action === 'invoice_paid' && !replayEventId) setSim((s) => ({ ...s, lastEventId: json.eventId }));
      setSimLogs((prev) => [{ ts: new Date().toLocaleTimeString(), title: replayEventId ? `Replay ${action} (${replayEventId})` : `${action.replace('_', ' ')} · @${sim.code}`, payload: json }, ...prev.slice(0, 9)]);
      showToast(res.ok ? (replayEventId ? 'Replayed webhook deduplicated cleanly' : `Simulated ${action.replace('_', ' ')}`) : json.error || 'Simulation failed');
      if (res.ok) await loadOverview();
    } finally {
      setSim((s) => ({ ...s, running: false }));
    }
  }

  async function handleGenerateApiKey(e: React.FormEvent) {
    e.preventDefault();
    const { res, json } = await sendJson('/api/api-keys', { name: newKeyName || 'Production backend key' });
    if (!res.ok) return showToast(json.error || 'Failed to generate key');
    setCreatedSecretKey(json.secretKey);
    setNewKeyName('');
    showToast('New admin API key created');
    await loadOverview();
  }

  if (!authChecked) {
    return <div className="flex min-h-dvh items-center justify-center bg-[#FAFAFA] px-6 py-12"><div className={`${CARD_CLS} min-h-[380px] w-full max-w-md p-8`} aria-busy="true" /></div>;
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#FAFAFA] px-6 py-12 pb-[max(3rem,env(safe-area-inset-bottom))] text-[#171717]">
        <div className={`${CARD_CLS} w-full max-w-md p-6 sm:p-8`}>
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2"><ShairMark className="h-6 w-6" /><span className="text-base font-medium leading-none text-[#171717]">Shair</span></Link>
            <span className="text-xs text-[#737373]">Founder console</span>
          </div>
          <h1 className="mt-6 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">Founder sign in</h1>
          <p className="mt-2 text-sm leading-5 text-[#525252]">Admin routes enforce signed session cookies or scoped API keys. Partner tokens stay isolated.</p>
          <form onSubmit={(e) => { e.preventDefault(); handleLogin(false); }} className="mt-6 space-y-4">
            <div>
              <label htmlFor="founder-password" className="block text-xs font-medium text-[#525252]">Admin password</label>
              <input id="founder-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="SHAIR_ADMIN_PASSWORD" className={INPUT_CLS} />
            </div>
            {authError && <div className="rounded-[8px] border border-[#DC2626]/20 bg-[#FAFAFA] px-3 py-2 text-xs text-[#DC2626]">{authError}</div>}
            <button type="submit" className={`h-10 w-full px-4 text-sm ${demoMode ? `${BTN_SECONDARY} border-[#171717]/12 bg-[#F4F4F5] hover:bg-[#E4E4E7]` : BTN_PRIMARY}`}>
              <Lock className={`h-4 w-4 shrink-0 ${demoMode ? 'text-[#525252]' : 'text-white'}`} strokeWidth={1.5} />Sign in
            </button>
          </form>
          {demoMode && (
            <div className="mt-6 border-t border-[#171717]/8 pt-6">
              <button type="button" onClick={() => handleLogin(true)} className={`${BTN_PRIMARY} h-11 w-full px-4 text-sm`}>
                Enter demo founder workspace <ArrowUpRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              </button>
              <p className="mt-2 text-center font-mono text-xs text-[#737373]">Local demo password: shair-demo-admin</p>
            </div>
          )}
          <div className="mt-6 flex items-center justify-between text-xs text-[#737373]">
            <Link href="/" className="transition-colors duration-150 hover:text-[#171717]">Back to landing</Link>
            <Link href="/portal" className="transition-colors duration-150 hover:text-[#171717]">Partner portal</Link>
          </div>
        </div>
      </div>
    );
  }

  const activeProg = data?.programs[0];
  const scriptSnippet = `<script src="${origin}/shair.js" data-program="${activeProg?.slug || 'pulseflow'}" data-cookie-days="${activeProg?.cookie_window_days || 60}" async></script>`;
  const checkoutSnippet = `// Pass Shair referral into Stripe Checkout Session\nconst ref = typeof window !== 'undefined' ? window.Shair?.referral : undefined;\n\nconst session = await stripe.checkout.sessions.create({\n  mode: 'subscription',\n  client_reference_id: ref || undefined,\n  metadata: ref ? { shair_referral: ref } : undefined,\n  line_items: [{ price: 'price_pro_monthly', quantity: 1 }],\n  success_url: 'https://yourapp.com/welcome',\n  cancel_url: 'https://yourapp.com/pricing',\n});`;
  const topPartners = data ? data.affiliates.slice(0, 5) : [];
  const maxPartnerRev = Math.max(...topPartners.map((a) => a.driven_revenue_cents), 1);
  const [title, subtitle] = TAB_TITLES[tab];

  return (
    <div className="flex min-h-dvh bg-[#FAFAFA] text-[#171717]">
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-[#171717]/8 bg-white lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-[#171717]/8 px-4">
          <Link href="/" className="flex items-center gap-2"><ShairMark className="h-6 w-6" /><span className="text-base font-medium leading-none text-[#171717]">Shair</span></Link>
          <span className="font-mono text-xs text-[#737373]">Founder</span>
        </div>
        <div className="flex flex-1 flex-col px-3 py-4">
          <div className="mb-2 px-3 text-xs text-[#737373]">Workspace</div>
          <nav className="space-y-1">
            {NAV_ITEMS.map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button key={id} type="button" onClick={() => setTab(id)} className={`flex h-9 w-full items-center gap-2 rounded-[8px] px-3 text-sm transition-[background-color,color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] ${active ? 'border border-[#171717]/8 bg-[#F4F4F5] font-medium text-[#171717]' : 'border border-transparent text-[#525252] hover:bg-[#FAFAFA] hover:text-[#171717]'}`}>
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#1E3A8A]' : 'text-[#737373]'}`} strokeWidth={1.5} />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>
          <div className="mt-6 mb-2 px-3 text-xs text-[#737373]">Surfaces</div>
          <div className="space-y-1">
            <Link href="/portal" className="flex h-9 items-center gap-2 rounded-[8px] px-3 text-sm text-[#525252] transition-colors duration-150 hover:bg-[#FAFAFA] hover:text-[#171717]"><ExternalLink className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />Partner portal</Link>
            <Link href="/join/pulseflow" className="flex h-9 items-center gap-2 rounded-[8px] px-3 text-sm text-[#525252] transition-colors duration-150 hover:bg-[#FAFAFA] hover:text-[#171717]"><ArrowUpRight className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />Public signup</Link>
          </div>
        </div>
        <div className="border-t border-[#171717]/8 p-4">
          <div className="flex items-center gap-2">
            <button type="button" onClick={loadOverview} disabled={loading} className={`${BTN_SECONDARY} h-8 flex-1 px-3 text-xs text-[#525252] hover:text-[#171717]`}><RefreshCcw className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />Refresh</button>
            <button type="button" onClick={handleLogout} className={`${BTN_SECONDARY} h-8 px-3 text-xs text-[#525252] hover:border-[#DC2626]/30 hover:text-[#DC2626]`} title="Sign out" aria-label="Sign out"><LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} /></button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-[#171717]/8 bg-white lg:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2"><ShairMark className="h-5 w-5" /><span className="text-base font-medium text-[#171717]">Shair</span></Link>
            <div className="flex items-center gap-2">
              <Link href="/portal" className="px-2 py-1 text-xs font-medium text-[#525252] hover:text-[#171717]">Portal</Link>
              <button type="button" onClick={handleLogout} className={`${BTN_SECONDARY} h-8 px-2.5 text-xs text-[#525252]`}><LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />Sign out</button>
            </div>
          </div>
          <div className="flex gap-1 overflow-x-auto border-t border-[#171717]/8 px-4 py-2">
            {NAV_ITEMS.map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`h-8 shrink-0 rounded-[8px] px-3 text-xs font-medium transition-[background-color,transform] duration-150 active:scale-[0.98] ${tab === id ? 'border border-[#171717]/8 bg-[#F4F4F5] text-[#171717]' : 'text-[#525252]'}`}>{label}</button>
            ))}
          </div>
        </header>

        {toast && (
          <div role="status" className="shair-toast fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-50 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-[8px] border border-[#171717]/12 bg-[#171717] px-4 py-3 text-xs font-medium text-white shadow-[0_8px_24px_rgba(0,0,0,0.12)] sm:right-6">
            <Check className="h-4 w-4 shrink-0 text-[#4CC38A]" strokeWidth={1.5} /><span className="truncate">{toast}</span>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#171717]/8 pb-6">
            <div className="min-w-0">
              <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">{title}</h1>
              <p className="mt-1 text-sm text-[#525252]">{subtitle}</p>
            </div>
            {tab === 'overview' && (
              <div className="flex flex-wrap items-center gap-2">
                <a href="/api/payouts/export?mode=due" className={`${BTN_SECONDARY} h-9 px-3 text-xs`}><Download className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} />Export due CSV</a>
                <a href="/api/payouts/export?mode=history" className={`${BTN_SECONDARY} h-9 px-3 text-xs text-[#525252] hover:text-[#171717]`}>Paid history CSV</a>
                <button type="button" onClick={() => handleRunPayoutBatch()} className={`${BTN_PRIMARY} h-9 px-4 text-xs`}><Wallet className="h-4 w-4 shrink-0" strokeWidth={1.5} />Mark eligible batch paid</button>
              </div>
            )}
          </div>

          {!data ? (
            <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
              {[0, 1, 2, 3].map((i) => <div key={i} className={`${CARD_CLS} h-[122px] p-5`} />)}
            </section>
          ) : (
            <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Affiliate-driven revenue" value={formatCurrencyCents(data.kpis.totalRevenueCents)} sub={<span className="text-[#16A34A]">+14.2% vs last month</span>} />
              <StatCard label="Pending commissions" value={formatCurrencyCents(data.kpis.pendingCommissionsCents)} sub={<><span className={data.kpis.totalClawedBackCents > 0 ? 'font-mono text-[#DC2626]' : ''}>{data.kpis.totalClawedBackCents > 0 ? `−${formatCurrencyCents(data.kpis.totalClawedBackCents)}` : '$0.00'}</span> clawed back vs last month</>} />
              <StatCard label="Paid out to partners" value={formatCurrencyCents(data.kpis.paidOutCents)} sub={`${data.payouts.length} settled batch${data.payouts.length === 1 ? '' : 'es'} · 0% platform cut`} />
              <StatCard label="Click to paid conversion" value={formatPercent(data.kpis.conversionRate)} sub={`${data.kpis.totalConversions} paid / ${data.kpis.validClicks} clicks · ${data.kpis.activeAffiliates} active partners`} />
            </section>
          )}

          {data && tab === 'overview' && (
            <div className="mt-6 space-y-6">
              <div className="grid gap-6 xl:grid-cols-12">
                <section className={`${CARD_CLS} min-w-0 p-6 xl:col-span-8`}>
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
                    <div>
                      <h2 className="text-sm font-medium text-[#171717]">Affiliate revenue vs commission</h2>
                      <p className="mt-1 text-xs text-[#737373]">Net Stripe invoice volume paired against accrued partner commissions</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-[#525252]">
                      <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[2px] bg-[#D4D4D8]" />Net revenue</span>
                      <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[2px] bg-[#1E3A8A]" />Partner commission</span>
                    </div>
                  </div>
                  <RevenueChart rev={data.kpis.totalRevenueCents} comm={data.kpis.pendingCommissionsCents + data.kpis.paidOutCents} />
                </section>

                <section className={`${CARD_CLS} flex min-w-0 flex-col p-6 xl:col-span-4`}>
                  <div className="flex items-center justify-between pb-4">
                    <div><h2 className="text-sm font-medium text-[#171717]">Top partners</h2><p className="mt-1 text-xs text-[#737373]">Ranked by net revenue driven</p></div>
                    <span className="font-mono text-xs tabular-nums text-[#737373]">{data.kpis.activeAffiliates} active</span>
                  </div>
                  {topPartners.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center py-10 text-xs text-[#737373]">No partners enrolled yet</div>
                  ) : (
                    <div className="mt-2 flex-1 space-y-4">
                      {topPartners.map((p, idx) => (
                        <div key={p.id}>
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <div className="min-w-0 truncate" title={`${p.name} @${p.code}`}><span className="font-medium text-[#171717]">{p.name}</span><span className="ml-2 font-mono text-[#737373]">@{p.code}</span></div>
                            <span className="shrink-0 font-mono font-medium tabular-nums text-[#171717]">{formatCurrencyCents(p.driven_revenue_cents)}</span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[4px] bg-[#171717]/6">
                            <div className={`h-full rounded-[4px] ${idx === 0 ? 'bg-[#1E3A8A]' : 'bg-[#A3A3A3]'}`} style={{ width: `${Math.max(6, Math.round((p.driven_revenue_cents / maxPartnerRev) * 100))}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              <section className={`${CARD_CLS} overflow-hidden`}>
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#171717]/8 px-6 py-4">
                  <div><h2 className="text-sm font-medium text-[#171717]">Partner directory</h2><p className="mt-1 text-xs text-[#737373]">Approve or pause partners, review fraud flags, and settle individual payouts</p></div>
                  <span className="font-mono text-xs tabular-nums text-[#737373]">{data.affiliates.length} total</span>
                </div>
                {data.affiliates.length === 0 ? (
                  <div className="px-6 py-10 text-center text-xs text-[#737373]">No affiliates registered yet. Share your <code className="font-mono">/join/[slug]</code> link to onboard partners.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[#171717]/8 bg-[#FAFAFA] text-xs text-[#737373]">
                        <tr>
                          <th className="px-6 py-3 font-normal">Partner</th><th className="px-4 py-3 font-normal">Status</th>
                          <th className="px-4 py-3 text-right font-normal">Clicks / conv</th><th className="px-4 py-3 text-right font-normal">Driven revenue</th>
                          <th className="px-4 py-3 text-right font-normal">Pending due</th><th className="px-4 py-3 text-right font-normal">Paid</th><th className="px-6 py-3 text-right font-normal">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#171717]/8">
                        {data.affiliates.map((aff) => (
                          <tr key={aff.id} className="transition-colors duration-150 hover:bg-[#FAFAFA]">
                            <td className="max-w-[320px] px-6 py-4">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="truncate font-medium text-[#171717]" title={aff.name}>{aff.name}</span>
                                <span className="shrink-0 font-mono text-xs text-[#737373]">?via={aff.code}</span>
                                {aff.fraud_flag_count > 0 && <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums text-[#DC2626]"><ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} />{aff.fraud_flag_count}</span>}
                              </div>
                              <div className="mt-1 truncate text-xs text-[#737373]" title={aff.email}>{aff.email} · {aff.payout_method.replace('_', ' ')} ({aff.program_slug})</div>
                            </td>
                            <td className="px-4 py-4"><StatusLabel status={aff.status} /></td>
                            <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-xs tabular-nums text-[#525252]">{aff.click_count} / {aff.conversion_count}</td>
                            <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-xs tabular-nums text-[#171717]">{formatCurrencyCents(aff.driven_revenue_cents)}</td>
                            <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-xs font-medium tabular-nums text-[#171717]">{formatCurrencyCents(aff.pending_commission_cents)}</td>
                            <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-xs tabular-nums text-[#525252]">{formatCurrencyCents(aff.paid_commission_cents)}</td>
                            <td className="whitespace-nowrap px-6 py-4 text-right">
                              <div className="flex items-center justify-end gap-2">
                                {aff.status !== 'active' ? (
                                  <button type="button" onClick={() => patchAndRefresh(`/api/affiliates/${aff.id}`, { status: 'active' }, 'Affiliate status updated to active', 'Failed to update affiliate')} className="h-7 rounded-[6px] border border-[#1E3A8A]/25 bg-[#F4F4F5] px-2.5 text-xs font-medium text-[#1E3A8A] transition-[background-color,color,transform] duration-150 hover:bg-[#1E3A8A] hover:text-white active:scale-[0.98]">Approve</button>
                                ) : (
                                  <button type="button" onClick={() => patchAndRefresh(`/api/affiliates/${aff.id}`, { status: 'paused' }, 'Affiliate status updated to paused', 'Failed to update affiliate')} className={`${BTN_SECONDARY} h-7 rounded-[6px] px-2.5 text-xs font-normal text-[#525252] hover:text-[#171717]`}>Pause</button>
                                )}
                                {aff.pending_commission_cents > 0 && (
                                  <button type="button" onClick={() => handleRunPayoutBatch(aff.id)} className={`${BTN_SECONDARY} h-7 rounded-[6px] border-[#171717]/12 bg-[#F4F4F5] px-2.5 text-xs hover:bg-[#E4E4E7]`}>Mark paid</button>
                                )}
                                <Link href={`/portal/${aff.code}`} className={`${BTN_SECONDARY} h-7 gap-1 rounded-[6px] border-[#171717]/8 px-2 text-xs font-normal text-[#525252] hover:text-[#171717]`} title="Inspect partner portal as founder">Portal <ArrowUpRight className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} /></Link>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <div className="grid gap-6 xl:grid-cols-12">
                <section className={`${CARD_CLS} min-w-0 overflow-hidden xl:col-span-7`}>
                  <div className="flex items-center justify-between border-b border-[#171717]/8 px-6 py-4">
                    <div><h3 className="text-sm font-medium text-[#171717]">Stripe commission ledger</h3><p className="mt-1 text-xs text-[#737373]">Integer-cent accruals and proportional refund clawbacks</p></div>
                    <button type="button" onClick={() => setTab('simulator')} className="shrink-0 text-xs font-medium text-[#1E3A8A] transition-colors duration-150 hover:text-[#172E6E]">Simulate webhook</button>
                  </div>
                  {data.commissions.length === 0 ? (
                    <div className="px-6 py-10 text-center text-xs text-[#737373]">No Stripe commissions accrued yet</div>
                  ) : (
                    <div className="divide-y divide-[#171717]/8">
                      {data.commissions.slice(0, 8).map((c) => {
                        const net = c.commission_cents - c.clawed_back_cents;
                        const muted = c.status === 'reversed' || c.status === 'blocked';
                        return (
                          <div key={c.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="font-mono font-medium text-[#171717]">@{c.affiliate_code}</span>
                                <StatusLabel status={c.status} />
                                {c.clawed_back_cents > 0 && <span className="font-mono tabular-nums text-[#DC2626]">−{formatCurrencyCents(c.clawed_back_cents)} clawback</span>}
                              </div>
                              <div className="mt-1 truncate text-xs text-[#737373]" title={c.customer_email || ''}>{c.customer_email || 'Stripe customer'} · <span className="font-mono">{c.stripe_invoice_id || c.stripe_event_id}</span> · {formatShortDate(c.created_at)}</div>
                            </div>
                            <div className="flex shrink-0 items-center gap-3">
                              <div className="text-right font-mono tabular-nums">
                                <div className={`text-sm font-medium ${muted ? 'text-[#737373]' : net > 0 ? 'text-[#16A34A]' : 'text-[#171717]'}`}>{net > 0 && !muted ? '+' : ''}{formatCurrencyCents(net, c.currency)}</div>
                                <div className="mt-0.5 text-xs text-[#737373]">of {formatCurrencyCents(c.gross_amount_cents, c.currency)}</div>
                              </div>
                              {(c.status === 'flagged' || c.status === 'pending') && (
                                <div className="flex gap-1.5">
                                  <button type="button" onClick={() => patchAndRefresh(`/api/commissions/${c.id}`, { status: 'approved' }, 'Commission marked as approved', 'Failed to update commission')} className={`${BTN_SECONDARY} h-7 rounded-[6px] bg-[#F4F4F5] px-2 text-xs hover:bg-[#E4E4E7]`}>Approve</button>
                                  <button type="button" onClick={() => patchAndRefresh(`/api/commissions/${c.id}`, { status: 'blocked' }, 'Commission marked as blocked', 'Failed to update commission')} className={`${BTN_SECONDARY} h-7 rounded-[6px] px-2 text-xs font-normal text-[#DC2626]`}>Reject</button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <div className="min-w-0 space-y-6 xl:col-span-5">
                  <section className={`${CARD_CLS} overflow-hidden`}>
                    <div className="flex items-center justify-between border-b border-[#171717]/8 px-6 py-4">
                      <h3 className="text-sm font-medium text-[#171717]">Settled payout batches</h3>
                      <span className="font-mono text-xs tabular-nums text-[#737373]">{data.payouts.length} batches</span>
                    </div>
                    {data.payouts.length === 0 ? (
                      <div className="px-6 py-6 text-center text-xs text-[#737373]">No payout batches settled yet</div>
                    ) : (
                      <div className="divide-y divide-[#171717]/8">
                        {data.payouts.slice(0, 5).map((p) => (
                          <div key={p.id} className="flex items-center justify-between gap-4 px-6 py-4 text-xs">
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium text-[#171717]" title={`${p.affiliate_name} @${p.affiliate_code}`}>{p.affiliate_name} <span className="font-mono font-normal text-[#737373]">@{p.affiliate_code}</span></div>
                              <div className="mt-1 truncate text-xs text-[#737373]" title={p.reference_note}>{p.method.replace('_', ' ')} · {p.reference_note} · {formatShortDate(p.paid_at)}</div>
                            </div>
                            <div className="shrink-0 text-right font-mono tabular-nums">
                              <div className="font-medium text-[#171717]">{formatCurrencyCents(p.amount_cents, p.currency)}</div>
                              <div className="mt-0.5 text-xs text-[#737373]">{p.commission_count} inv</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className={`${CARD_CLS} overflow-hidden`}>
                    <div className="flex items-center justify-between border-b border-[#171717]/8 px-6 py-4">
                      <h3 className="text-sm font-medium text-[#171717]">Anti-fraud guard log</h3>
                      <span className="font-mono text-xs tabular-nums text-[#737373]">{data.fraudEvents.length} events</span>
                    </div>
                    {data.fraudEvents.length === 0 ? (
                      <div className="px-6 py-6 text-center text-xs text-[#737373]">No suspicious activity recorded</div>
                    ) : (
                      <div className="divide-y divide-[#171717]/8">
                        {data.fraudEvents.slice(0, 5).map((fe) => (
                          <div key={fe.id} className="px-6 py-4 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-mono font-medium text-[#DC2626]">{fe.event_type}</span>
                              <span className="shrink-0 font-mono text-[#737373]">{formatShortDate(fe.created_at)}</span>
                            </div>
                            <p className="mt-1 break-words leading-5 text-[#525252]">{fe.reason}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </div>
          )}

          {data && tab === 'programs' && (
            <div className="mt-6 grid gap-6 xl:grid-cols-12">
              <div className="min-w-0 space-y-4 xl:col-span-7">
                {data.programs.length === 0 ? (
                  <div className={`${CARD_CLS} p-10 text-center text-xs text-[#737373]`}>No programs configured yet. Create your first affiliate program on the right.</div>
                ) : (
                  data.programs.map((p) => {
                    const joinUrl = `${origin}/join/${p.slug}`;
                    return (
                      <div key={p.id} className={`${CARD_CLS} p-6`}>
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-3"><h3 className="break-words text-base font-medium text-[#171717]">{p.name}</h3><StatusLabel status={p.status} /></div>
                            <p className="mt-1 truncate font-mono text-xs text-[#737373]" title={p.product_url}>{p.slug} · {p.product_url}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button type="button" onClick={() => { const next = p.status === 'active' ? 'paused' : 'active'; patchAndRefresh(`/api/programs/${p.id}`, { status: next }, `Program ${next === 'active' ? 'resumed' : 'paused'}`, 'Failed to update program'); }} className={`${BTN_SECONDARY} h-8 px-3 text-xs text-[#525252] hover:text-[#171717]`}>{p.status === 'active' ? 'Pause' : 'Resume'}</button>
                            <Link href={`/join/${p.slug}`} className={`${BTN_SECONDARY} h-8 gap-1 bg-[#F4F4F5] px-3 text-xs hover:bg-[#E4E4E7]`}>Open signup <ArrowUpRight className="h-4 w-4 shrink-0 text-[#525252]" strokeWidth={1.5} /></Link>
                          </div>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-4 rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] p-4 text-xs sm:grid-cols-4">
                          {[
                            ['Commission', p.commission_type === 'percentage' ? formatBps(p.commission_bps) : formatCurrencyCents(p.fixed_commission_cents)],
                            ['Recurring', p.recurring_months ? `${p.recurring_months} mo` : 'Lifetime'],
                            ['Cookie window', `${p.cookie_window_days} days`],
                            ['Min payout', formatCurrencyCents(p.min_payout_cents)],
                          ].map(([l, v]) => (
                            <div key={l} className="min-w-0"><div className="text-[#737373]">{l}</div><div className="mt-1 truncate font-mono font-medium tabular-nums text-[#171717]">{v}</div></div>
                          ))}
                        </div>
                        <div className="mt-4 flex items-center justify-between gap-2 rounded-[8px] border border-[#171717]/8 bg-white px-3 py-1.5 text-xs">
                          <span className="min-w-0 truncate font-mono text-[#525252]" title={joinUrl}>{joinUrl}</span>
                          <CopyButton text={joinUrl} label="Copy URL" variant="ghost" minWidthClass="min-w-[84px]" />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="min-w-0 xl:col-span-5">
                <form onSubmit={handleCreateProgram} className={`${CARD_CLS} p-6`}>
                  <div className="flex items-center gap-2"><Plus className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} /><h3 className="text-sm font-medium text-[#171717]">Create affiliate program</h3></div>
                  <p className="mt-1 text-xs text-[#737373]">Configure recurring rules, attribution window, and fraud guardrails</p>
                  <div className="mt-6 space-y-4 text-xs">
                    <div><label className="font-medium text-[#525252]">Program name</label><input required maxLength={80} value={prog.name} onChange={(e) => setProg({ ...prog, name: e.target.value })} placeholder="CloudMetrics Pro Partners" className={INPUT_CLS} /></div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="min-w-0"><label className="font-medium text-[#525252]">Slug (optional)</label><input maxLength={48} value={prog.slug} onChange={(e) => setProg({ ...prog, slug: e.target.value })} placeholder="cloudmetrics" className={`${INPUT_CLS} font-mono`} /></div>
                      <div className="min-w-0"><label className="font-medium text-[#525252]">Product URL</label><input required value={prog.url} onChange={(e) => setProg({ ...prog, url: e.target.value })} className={`${INPUT_CLS} font-mono`} /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <label className="font-medium text-[#525252]">Commission model</label>
                        <select value={prog.type} onChange={(e) => setProg({ ...prog, type: e.target.value as 'percentage' | 'fixed' })} className={INPUT_CLS}>
                          <option value="percentage">Percentage (%)</option><option value="fixed">Fixed bounty ($)</option>
                        </select>
                      </div>
                      <div className="min-w-0">
                        <label className="font-medium text-[#525252]">{prog.type === 'percentage' ? 'Commission %' : 'Fixed bounty ($)'}</label>
                        <input type="number" min="1" max={prog.type === 'percentage' ? '100' : '10000'} step={prog.type === 'percentage' ? '0.5' : '1'} value={prog.type === 'percentage' ? prog.percent : prog.fixed} onChange={(e) => setProg(prog.type === 'percentage' ? { ...prog, percent: e.target.value } : { ...prog, fixed: e.target.value })} className={`${INPUT_CLS} font-mono`} />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="min-w-0"><label className="font-medium text-[#525252]">Recurring (mo)</label><input value={prog.recurring} onChange={(e) => setProg({ ...prog, recurring: e.target.value })} placeholder="Lifetime" className={`${INPUT_CLS} font-mono`} /></div>
                      <div className="min-w-0"><label className="font-medium text-[#525252]">Cookie days</label><input type="number" min="1" max="365" value={prog.cookieDays} onChange={(e) => setProg({ ...prog, cookieDays: e.target.value })} className={`${INPUT_CLS} font-mono`} /></div>
                      <div className="min-w-0"><label className="font-medium text-[#525252]">Min payout ($)</label><input type="number" min="0" value={prog.minPayout} onChange={(e) => setProg({ ...prog, minPayout: e.target.value })} className={`${INPUT_CLS} font-mono`} /></div>
                    </div>
                    <div className="space-y-2 pt-2">
                      <label className="flex items-center gap-2 text-xs text-[#525252]"><input type="checkbox" checked={prog.autoApprove} onChange={(e) => setProg({ ...prog, autoApprove: e.target.checked })} className="rounded border-[#171717]/20 accent-[#1E3A8A]" />Auto-approve new partner signups on /join/[slug]</label>
                      <label className="flex items-center gap-2 text-xs text-[#525252]"><input type="checkbox" checked={prog.blockSameDomain} onChange={(e) => setProg({ ...prog, blockSameDomain: e.target.checked })} className="rounded border-[#171717]/20 accent-[#1E3A8A]" />Flag same-company domain self-referrals automatically</label>
                    </div>
                    <button type="submit" className={`${BTN_PRIMARY} mt-2 h-10 w-full px-4 text-sm`}>Create program</button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {data && tab === 'simulator' && (
            <div className="mt-6 grid gap-6 xl:grid-cols-12">
              <div className={`${CARD_CLS} min-w-0 p-6 xl:col-span-5`}>
                <h2 className="text-sm font-medium text-[#171717]">Stripe webhook &amp; attribution simulator</h2>
                <p className="mt-1 text-xs leading-5 text-[#525252]">Every simulated event signs a valid <code className="font-mono">HMAC-SHA256 stripe-signature</code> header and writes to the SQLite ledger.</p>
                <div className="mt-6 space-y-4 text-xs">
                  <div>
                    <label className="font-medium text-[#525252]">Target affiliate</label>
                    <select value={sim.code} onChange={(e) => setSim({ ...sim, code: e.target.value })} className={INPUT_CLS}>
                      {data.affiliates.map((a) => <option key={a.id} value={a.code}>{a.name} (?via={a.code}) — {a.status}</option>)}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className="font-medium text-[#525252]">Invoice amount ($)</label><input type="number" min="1" max="100000" value={sim.amount} onChange={(e) => setSim({ ...sim, amount: e.target.value })} className={`${INPUT_CLS} font-mono`} /></div>
                    <div><label className="font-medium text-[#525252]">Refund clawback (%)</label><input type="number" min="1" max="100" value={sim.refundPct} onChange={(e) => setSim({ ...sim, refundPct: e.target.value })} className={`${INPUT_CLS} font-mono`} /></div>
                  </div>
                  <div><label className="font-medium text-[#525252]">Customer email</label><input type="email" value={sim.email} onChange={(e) => setSim({ ...sim, email: e.target.value })} className={`${INPUT_CLS} font-mono`} /></div>
                </div>
                <div className="mt-6 space-y-2">
                  <button type="button" disabled={sim.running} onClick={() => runSimulator('click')} className={`${BTN_SECONDARY} h-10 w-full justify-between bg-[#FAFAFA] px-4 text-xs`}><span className="truncate">1. Simulate click (?via={sim.code})</span><span className="shrink-0 font-mono text-[#737373]">POST /api/track/click</span></button>
                  <button type="button" disabled={sim.running} onClick={() => runSimulator('invoice_paid')} className={`${BTN_PRIMARY} h-10 w-full justify-between px-4 text-xs`}><span className="truncate">2. Simulate invoice.paid (${sim.amount})</span><span className="shrink-0 font-mono text-white/80">HMAC-SHA256</span></button>
                  <button type="button" disabled={sim.running} onClick={() => runSimulator('refund')} className={`${BTN_SECONDARY} h-10 w-full justify-between px-4 text-xs`}><span className="truncate">3. Simulate charge.refunded ({sim.refundPct}%)</span><span className="shrink-0 font-mono text-[#737373]">Proportional</span></button>
                  <button type="button" disabled={sim.running} onClick={() => runSimulator('self_referral')} className={`${BTN_SECONDARY} h-10 w-full justify-between border-[#DC2626]/20 px-4 text-xs text-[#DC2626]`}><span className="truncate">4. Simulate self-referral fraud attempt</span><span className="shrink-0 font-mono">Auto-block</span></button>
                  {sim.lastEventId && <button type="button" disabled={sim.running} onClick={() => runSimulator('invoice_paid', sim.lastEventId!)} className={`${BTN_SECONDARY} h-10 w-full justify-between px-4 text-xs text-[#525252] hover:text-[#171717]`}><span>5. Replay last event ID</span><span className="truncate font-mono text-[#737373]">{sim.lastEventId}</span></button>}
                </div>
              </div>
              <div className="min-w-0 rounded-[12px] border border-[#171717]/12 bg-[#171717] p-6 text-[#E5E5E5] xl:col-span-7">
                <div className="flex items-center justify-between border-b border-white/10 pb-3 font-mono text-xs">
                  <span className="font-medium text-white">Webhook verification &amp; ledger output</span>
                  <span className="tabular-nums text-[#A3A3A3]">{simLogs.length} event{simLogs.length === 1 ? '' : 's'}</span>
                </div>
                {simLogs.length === 0 ? (
                  <div className="py-16 text-center font-mono text-xs text-[#A3A3A3]">Trigger steps 1 through 4 on the left to inspect signed Stripe webhook receipts</div>
                ) : (
                  <div className="mt-4 max-h-[520px] space-y-4 overflow-y-auto pr-1">
                    {simLogs.map((entry, idx) => (
                      <div key={`${entry.ts}-${idx}`} className="rounded-[8px] border border-white/10 bg-white/5 p-4">
                        <div className="flex items-center justify-between gap-2 font-mono text-xs"><span className="truncate font-medium text-white">{entry.title}</span><span className="shrink-0 text-[#A3A3A3]">{entry.ts}</span></div>
                        <pre className="mt-2 overflow-x-auto font-mono text-xs leading-5 text-[#D4D4D4]">{JSON.stringify(entry.payload, null, 2)}</pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {data && tab === 'install' && (
            <div className="mt-6 grid gap-6 xl:grid-cols-12">
              <div className="min-w-0 space-y-6 xl:col-span-7">
                {[['1. Drop-in attribution script', scriptSnippet], ['2. Pass referral into Stripe Checkout', checkoutSnippet]].map(([h, code]) => (
                  <section key={h} className={`${CARD_CLS} p-6`}>
                    <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-medium text-[#171717]">{h}</h2><CopyButton text={code} onError={() => showToast('Copy failed — copy manually')} /></div>
                    <pre className="mt-4 overflow-x-auto rounded-[8px] bg-[#171717] p-4 font-mono text-xs leading-6 text-[#E5E5E5]"><code>{code}</code></pre>
                  </section>
                ))}
                <section className={`${CARD_CLS} p-6`}>
                  <h2 className="text-sm font-medium text-[#171717]">3. Stripe webhook endpoint</h2>
                  <p className="mt-1 text-xs text-[#525252]">Subscribe to <code className="font-mono">checkout.session.completed</code>, <code className="font-mono">invoice.paid</code>, <code className="font-mono">charge.refunded</code>, and <code className="font-mono">invoice.voided</code>.</p>
                  <div className="mt-4 flex items-center justify-between gap-2 rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] px-4 py-2 font-mono text-xs text-[#171717]">
                    <span className="min-w-0 truncate">{origin}/api/webhooks/stripe</span>
                    <CopyButton text={`${origin}/api/webhooks/stripe`} label="Copy URL" variant="ghost" minWidthClass="min-w-[84px]" />
                  </div>
                </section>
              </div>
              <div className="space-y-6 xl:col-span-5">
                <section className={`${CARD_CLS} p-6`}>
                  <div className="flex items-center gap-2"><KeyRound className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.5} /><h2 className="text-sm font-medium text-[#171717]">Admin API keys</h2></div>
                  <p className="mt-1 text-xs text-[#737373]">Stored as SHA-256 hashes. Pass via <code className="font-mono">Authorization: Bearer &lt;key&gt;</code>.</p>
                  <form onSubmit={handleGenerateApiKey} className="mt-4 flex gap-2">
                    <input value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} placeholder="Key label" className={`${INPUT_CLS} mt-0 h-9 flex-1`} />
                    <button type="submit" className={`${BTN_PRIMARY} h-9 shrink-0 px-4 text-xs`}>Generate</button>
                  </form>
                  {createdSecretKey && (
                    <div className="mt-4 rounded-[8px] border border-[#171717]/12 bg-[#F4F4F5] p-4 text-xs">
                      <div className="font-medium text-[#171717]">Copy your secret key now (shown once)</div>
                      <div className="mt-2 flex items-center justify-between gap-2 rounded-[6px] border border-[#171717]/8 bg-white px-3 py-1.5 font-mono text-xs text-[#171717]">
                        <span className="min-w-0 truncate">{createdSecretKey}</span>
                        <CopyButton text={createdSecretKey} variant="ghost" minWidthClass="min-w-[74px]" />
                      </div>
                    </div>
                  )}
                  <div className="mt-6 divide-y divide-[#171717]/8 border-t border-[#171717]/8">
                    {data.apiKeys.map((k) => (
                      <div key={k.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                        <div className="min-w-0"><div className="truncate font-medium text-[#171717]" title={k.name}>{k.name}</div><div className="mt-0.5 font-mono text-[#737373]">{k.key_prefix}••••••••</div></div>
                        <span className="shrink-0 font-mono text-[#737373]">{k.scope}</span>
                      </div>
                    ))}
                  </div>
                </section>
                <section className={`${CARD_CLS} p-6 text-xs`}>
                  <div className="flex items-center justify-between"><span className="font-medium text-[#171717]">Edition boundary (ee/)</span><span className="font-mono text-[#737373]">{data.enterprise.tier}</span></div>
                  <div className="mt-4 divide-y divide-[#171717]/8 border-t border-[#171717]/8">
                    {[
                      ['White-label badge removal', data.enterprise.removePoweredByBadge ? 'Enabled' : 'Cloud Pro ($29/mo)'],
                      ['Custom portal domain', data.enterprise.customPortalDomain || 'partners.yourapp.com'],
                      ['Automated Stripe / Wise', data.enterprise.automatedStripeConnectPayouts ? 'Enabled' : 'CSV export (OSS)'],
                    ].map(([l, v]) => (
                      <div key={l} className="flex items-center justify-between gap-3 py-3 last:pb-0 text-[#525252]"><span>{l}</span><span className="truncate font-medium text-[#171717]">{v}</span></div>
                    ))}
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
