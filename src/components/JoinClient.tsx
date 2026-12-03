'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Copy } from 'lucide-react';
import { formatBps, formatCurrencyCents } from '@/lib/format';
import { PoweredByBadge, ShairMark } from './PoweredByBadge';

interface PublicProgram {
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
}

interface SignupResult {
  code: string;
  name: string;
  status: string;
  referral_url: string;
  portal_access_key: string;
}

export function JoinClient({ programSlug }: { programSlug: string }) {
  const [program, setProgram] = useState<PublicProgram | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [payoutMethod, setPayoutMethod] = useState('wise');
  const [payoutDetails, setPayoutDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<SignupResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`/api/public/programs/${encodeURIComponent(programSlug)}`)
      .then(async (r) => {
        if (!r.ok) {
          setNotFound(true);
          return;
        }
        const json = await r.json();
        setProgram(json.program);
      })
      .catch(() => setNotFound(true));
  }, [programSlug]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/affiliates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          programSlug,
          name,
          email,
          code: code || undefined,
          payoutMethod,
          payoutDetails: payoutDetails || email,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not complete signup.');
        return;
      }
      setCreated(json.affiliate);
    } finally {
      setSubmitting(false);
    }
  }

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  }

  if (notFound) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F6] px-6">
        <div className="max-w-md rounded-2xl border border-[#E5E2DC] bg-white p-8 text-center">
          <h1 className="font-serif text-3xl text-[#121417]">Program not found</h1>
          <p className="mt-2 text-sm text-[#4B5563]">
            The affiliate program <code className="font-mono">{programSlug}</code> is either
            paused or does not exist.
          </p>
          <Link
            href="/join/pulseflow"
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            View PulseFlow Demo Program
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  if (!program) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] text-sm text-[#71717A]">
        Loading affiliate program…
      </div>
    );
  }

  const commissionDisplay =
    program.commission_type === 'percentage'
      ? `${formatBps(program.commission_bps)} recurring`
      : `${formatCurrencyCents(program.fixed_commission_cents)} per conversion`;

  const previewSlug =
    code.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') ||
    name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
    'yourname';

  return (
    <div className="min-h-screen bg-[#FAF9F6] px-6 py-12 text-[#121417]">
      <div className="mx-auto max-w-xl">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <ShairMark className="h-6 w-6" />
            <span className="text-sm font-semibold text-[#121417]">Shair</span>
          </Link>
          <Link href="/portal" className="text-xs font-medium text-[#4B5563] hover:text-[#121417]">
            Already a partner? Sign in →
          </Link>
        </div>

        <div className="mt-6 rounded-2xl border border-[#E5E2DC] bg-white p-8 shadow-[0_12px_32px_rgba(18,20,23,0.05)]">
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-800">
            AFFILIATE PARTNER PROGRAM
          </span>

          <h1 className="mt-4 font-serif text-4xl tracking-tight text-[#121417]">
            {program.name}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#4B5563]">
            Earn <strong className="text-[#121417]">{commissionDisplay}</strong>
            {program.recurring_months
              ? ` for ${program.recurring_months} months`
              : program.commission_type === 'percentage'
                ? ' for lifetime'
                : ''}{' '}
            on every paying customer you refer to{' '}
            <span className="font-mono text-xs text-[#121417]">{program.product_url}</span>.
          </p>

          <div className="mt-5 grid grid-cols-3 gap-3 rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] p-3.5 text-center text-xs">
            <div>
              <div className="font-mono text-base font-semibold text-emerald-700">
                {program.commission_type === 'percentage'
                  ? formatBps(program.commission_bps)
                  : formatCurrencyCents(program.fixed_commission_cents)}
              </div>
              <div className="text-[11px] text-[#71717A]">Commission</div>
            </div>
            <div>
              <div className="font-mono text-base font-semibold text-[#121417]">
                {program.cookie_window_days}d
              </div>
              <div className="text-[11px] text-[#71717A]">Cookie Window</div>
            </div>
            <div>
              <div className="font-mono text-base font-semibold text-[#121417]">
                {formatCurrencyCents(program.min_payout_cents)}
              </div>
              <div className="text-[11px] text-[#71717A]">Min Payout</div>
            </div>
          </div>

          {created ? (
            <div className="mt-6 space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div className="text-xs leading-relaxed text-emerald-950">
                  <div className="font-semibold">
                    Welcome aboard, {created.name}!{' '}
                    {created.status === 'active'
                      ? 'Your referral link is live immediately.'
                      : 'Your application is pending founder approval.'}
                  </div>
                  <div className="mt-1 text-emerald-800">
                    Save your portal access key below to sign in anytime.
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#71717A]">
                  Your Unique Referral Link
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] px-3.5 py-2.5">
                  <span className="truncate font-mono text-xs font-semibold text-[#121417]">
                    {created.referral_url}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyUrl(created.referral_url)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#71717A]">
                  Portal Access Key
                </div>
                <div className="mt-1 rounded-xl border border-[#E5E2DC] bg-[#0E1116] px-3.5 py-2.5 font-mono text-xs text-emerald-300">
                  {created.portal_access_key}
                </div>
              </div>

              <Link
                href={`/portal/${created.code}`}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#121417] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#23272F]"
              >
                Open My Partner Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4 text-xs">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="font-semibold text-[#4B5563]">Full Name / Brand</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Kim"
                    className="mt-1 w-full rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#4B5563]">Email Address</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@creator.dev"
                    className="mt-1 w-full rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-[#4B5563]">
                  Custom Handle (<span className="font-mono">?via=</span>)
                </label>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="alexkim"
                  className="mt-1 w-full rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
                <div className="mt-1 font-mono text-[11px] text-[#71717A]">
                  Preview: {program.product_url.replace(/\/+$/, '')}/?via=
                  <span className="font-semibold text-emerald-700">{previewSlug}</span>
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="font-semibold text-[#4B5563]">Payout Method</label>
                  <select
                    value={payoutMethod}
                    onChange={(e) => setPayoutMethod(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                  >
                    <option value="wise">Wise (USD / EUR / GBP)</option>
                    <option value="paypal">PayPal</option>
                    <option value="stripe_connect">Stripe Connect</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-[#4B5563]">Payout Email / Account</label>
                  <input
                    value={payoutDetails}
                    onChange={(e) => setPayoutDetails(e.target.value)}
                    placeholder="Defaults to your email"
                    className="mt-1 w-full rounded-xl border border-[#D8D4CC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting
                  ? 'Creating your partner link…'
                  : program.auto_approve_affiliates === 1
                    ? 'Join & Get My Referral Link'
                    : 'Apply to Join Program'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>

        <PoweredByBadge />
      </div>
    </div>
  );
}
