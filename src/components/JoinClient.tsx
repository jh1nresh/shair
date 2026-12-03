'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy } from 'lucide-react';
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
        setError(json.error || 'Could not complete signup');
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
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-6 text-[#171717]">
        <div className="w-full max-w-md rounded-[12px] border border-[#171717]/8 bg-white p-8 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
          <h1 className="text-2xl font-medium text-[#171717]">Program not found</h1>
          <p className="mt-2 text-sm leading-6 text-[#525252]">
            The affiliate program <code className="font-mono text-xs">{programSlug}</code> is paused
            or does not exist.
          </p>
          <Link
            href="/join/pulseflow"
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-[8px] bg-[#1E3A8A] px-4 text-xs font-medium text-white transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E]"
          >
            <span>View PulseFlow demo program</span>
            <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          </Link>
        </div>
      </div>
    );
  }

  if (!program) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] text-sm text-[#737373]">
        Loading affiliate program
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
    <div className="min-h-screen bg-[#FAFAFA] px-6 py-12 text-[#171717]">
      <div className="mx-auto max-w-xl">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <ShairMark className="h-6 w-6 shrink-0" />
            <span className="text-base font-medium leading-none text-[#171717]">Shair</span>
          </Link>
          <Link
            href="/portal"
            className="text-xs font-normal text-[#525252] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#171717]"
          >
            Already a partner? Sign in
          </Link>
        </div>

        <div className="mt-6 rounded-[12px] border border-[#171717]/8 bg-white p-8 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
          <p className="text-xs text-[#737373]">Affiliate partner program</p>

          <h1 className="mt-2 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">
            {program.name}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#525252]">
            Earn <span className="font-medium text-[#171717]">{commissionDisplay}</span>
            {program.recurring_months
              ? ` for ${program.recurring_months} months`
              : program.commission_type === 'percentage'
                ? ' for lifetime'
                : ''}{' '}
            on every paying customer referred to{' '}
            <span className="font-mono text-xs text-[#171717]">{program.product_url}</span>.
          </p>

          <div className="mt-6 grid grid-cols-3 gap-4 rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] p-4 text-xs">
            <div>
              <div className="text-[#737373]">Commission</div>
              <div className="mt-1 font-mono text-base font-medium tabular-nums text-[#171717]">
                {program.commission_type === 'percentage'
                  ? formatBps(program.commission_bps)
                  : formatCurrencyCents(program.fixed_commission_cents)}
              </div>
            </div>
            <div>
              <div className="text-[#737373]">Cookie window</div>
              <div className="mt-1 font-mono text-base font-medium tabular-nums text-[#171717]">
                {program.cookie_window_days}d
              </div>
            </div>
            <div>
              <div className="text-[#737373]">Min payout</div>
              <div className="mt-1 font-mono text-base font-medium tabular-nums text-[#171717]">
                {formatCurrencyCents(program.min_payout_cents)}
              </div>
            </div>
          </div>

          {created ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-[8px] border border-[#171717]/10 bg-[#F4F4F5] p-4 text-xs leading-5 text-[#171717]">
                <div className="font-medium">
                  Partner account created for {created.name} ·{' '}
                  {created.status === 'active'
                    ? 'Referral link active'
                    : 'Pending founder approval'}
                </div>
                <div className="mt-1 text-[#525252]">
                  Save your portal access key below to sign in anytime.
                </div>
              </div>

              <div>
                <div className="text-xs text-[#737373]">Your referral link</div>
                <div className="mt-2 flex items-center justify-between gap-2 rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] px-3 py-2.5">
                  <span className="truncate font-mono text-xs font-medium text-[#171717]">
                    {created.referral_url}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyUrl(created.referral_url)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[6px] bg-[#1E3A8A] px-3 text-xs font-medium text-white transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E]"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    ) : (
                      <Copy className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    )}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs text-[#737373]">Portal access key</div>
                <div className="mt-2 rounded-[8px] bg-[#171717] px-3 py-2.5 font-mono text-xs text-[#E5E5E5]">
                  {created.portal_access_key}
                </div>
              </div>

              <Link
                href={`/portal/${created.code}`}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-[#1E3A8A] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98]"
              >
                <span>Open partner dashboard</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4 text-xs">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="font-medium text-[#525252]">Full name or brand</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Kim"
                    className="mt-2 h-10 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-sm text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
                  />
                </div>
                <div>
                  <label className="font-medium text-[#525252]">Email address</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@creator.dev"
                    className="mt-2 h-10 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-sm text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
                  />
                </div>
              </div>

              <div>
                <label className="font-medium text-[#525252]">
                  Custom handle (<span className="font-mono">?via=</span>)
                </label>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="alexkim"
                  className="mt-2 h-10 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 font-mono text-sm text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
                />
                <div className="mt-2 font-mono text-xs text-[#737373]">
                  Preview: {program.product_url.replace(/\/+$/, '')}/?via=
                  <span className="font-medium text-[#171717]">{previewSlug}</span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="font-medium text-[#525252]">Payout method</label>
                  <select
                    value={payoutMethod}
                    onChange={(e) => setPayoutMethod(e.target.value)}
                    className="mt-2 h-10 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-sm text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
                  >
                    <option value="wise">Wise (USD / EUR / GBP)</option>
                    <option value="paypal">PayPal</option>
                    <option value="stripe_connect">Stripe Connect</option>
                  </select>
                </div>
                <div>
                  <label className="font-medium text-[#525252]">Payout email or account</label>
                  <input
                    value={payoutDetails}
                    onChange={(e) => setPayoutDetails(e.target.value)}
                    placeholder="Defaults to your email"
                    className="mt-2 h-10 w-full rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-sm text-[#171717] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-[8px] border border-[#DC2626]/20 bg-[#FAFAFA] px-3 py-2 text-xs text-[#DC2626]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-[#1E3A8A] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98] disabled:opacity-60"
              >
                <span>
                  {submitting
                    ? 'Creating partner link'
                    : program.auto_approve_affiliates === 1
                      ? 'Join and get referral link'
                      : 'Apply to join program'}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              </button>
            </form>
          )}
        </div>

        <PoweredByBadge />
      </div>
    </div>
  );
}
