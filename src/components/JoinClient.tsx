'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { formatBps, formatCurrencyCents } from '@/lib/format';
import { PoweredByBadge, ShairMark } from './PoweredByBadge';
import { BTN_PRIMARY, CARD_CLS, CopyButton, INPUT_CLS } from './ui';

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

  useEffect(() => {
    fetch(`/api/public/programs/${encodeURIComponent(programSlug)}`)
      .then(async (r) => {
        if (!r.ok) return setNotFound(true);
        setProgram((await r.json()).program);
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
      if (!res.ok) return setError(json.error || 'Could not complete signup');
      setCreated(json.affiliate);
    } finally {
      setSubmitting(false);
    }
  }

  if (notFound) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#FAFAFA] px-6 text-[#171717]">
        <div className={`${CARD_CLS} w-full max-w-md p-8`}>
          <h1 className="text-2xl font-medium text-[#171717]">Program not found</h1>
          <p className="mt-2 break-words text-sm leading-6 text-[#525252]">
            The affiliate program <code className="font-mono text-xs">{programSlug}</code> is paused or does not exist.
          </p>
          <Link href="/join/pulseflow" className={`${BTN_PRIMARY} mt-6 h-10 px-4 text-xs`}>
            <span>View PulseFlow demo program</span>
            <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          </Link>
        </div>
      </div>
    );
  }

  if (!program) {
    return (
      <div className="min-h-dvh bg-[#FAFAFA] px-6 py-12">
        <div className="mx-auto max-w-xl">
          <div className="h-6 w-24 rounded bg-[#171717]/8" />
          <div className={`${CARD_CLS} mt-6 min-h-[520px] p-8`} aria-busy="true" />
        </div>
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
    <div className="min-h-dvh bg-[#FAFAFA] px-6 py-12 pb-[max(3rem,env(safe-area-inset-bottom))] text-[#171717]">
      <div className="mx-auto max-w-xl">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2">
            <ShairMark className="h-6 w-6" />
            <span className="text-base font-medium leading-none text-[#171717]">Shair</span>
          </Link>
          <Link href="/portal" className="text-xs text-[#525252] transition-colors duration-150 hover:text-[#171717]">
            Already a partner? Sign in
          </Link>
        </div>

        <div className={`${CARD_CLS} mt-6 p-6 sm:p-8`}>
          <p className="text-xs text-[#737373]">Affiliate partner program</p>
          <h1 className="mt-2 break-words text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">
            {program.name}
          </h1>
          <p className="mt-2 break-words text-sm leading-6 text-[#525252]">
            Earn <span className="font-medium text-[#171717]">{commissionDisplay}</span>
            {program.recurring_months
              ? ` for ${program.recurring_months} months`
              : program.commission_type === 'percentage'
                ? ' for lifetime'
                : ''}{' '}
            on every paying customer referred to{' '}
            <span className="font-mono text-xs [overflow-wrap:anywhere] text-[#171717]">{program.product_url}</span>.
          </p>

          <div className="mt-6 grid grid-cols-3 gap-3 rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] p-4 text-xs">
            {[
              [
                'Commission',
                program.commission_type === 'percentage'
                  ? formatBps(program.commission_bps)
                  : formatCurrencyCents(program.fixed_commission_cents),
              ],
              ['Cookie window', `${program.cookie_window_days}d`],
              ['Min payout', formatCurrencyCents(program.min_payout_cents)],
            ].map(([label, val]) => (
              <div key={label} className="min-w-0">
                <div className="truncate text-[#737373]">{label}</div>
                <div className="mt-1 truncate font-mono text-base font-medium tabular-nums text-[#171717]" title={val}>
                  {val}
                </div>
              </div>
            ))}
          </div>

          {created ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-[8px] border border-[#171717]/10 bg-[#F4F4F5] p-4 text-xs leading-5 text-[#171717]">
                <div className="break-words font-medium">
                  Partner account created for {created.name} ·{' '}
                  {created.status === 'active' ? 'Referral link active' : 'Pending founder approval'}
                </div>
                <div className="mt-1 text-[#525252]">Save your portal access key below to sign in anytime.</div>
              </div>

              <div>
                <div className="text-xs text-[#737373]">Your referral link</div>
                <div className="mt-2 flex items-center justify-between gap-2 rounded-[8px] border border-[#171717]/8 bg-[#FAFAFA] px-3 py-2">
                  <span className="min-w-0 truncate font-mono text-xs font-medium text-[#171717]" title={created.referral_url}>
                    {created.referral_url}
                  </span>
                  <CopyButton text={created.referral_url} variant="primary" minWidthClass="min-w-[88px]" className="h-8" />
                </div>
              </div>

              <div>
                <div className="text-xs text-[#737373]">Portal access key</div>
                <div className="mt-2 break-all rounded-[8px] bg-[#171717] px-3 py-2.5 font-mono text-xs text-[#E5E5E5]">
                  {created.portal_access_key}
                </div>
              </div>

              <Link href={`/portal/${created.code}`} className={`${BTN_PRIMARY} h-11 w-full px-4 text-sm`}>
                <span>Open partner dashboard</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4 text-xs">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="font-medium text-[#525252]">Full name or brand</label>
                  <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Kim" className={INPUT_CLS} />
                </div>
                <div className="min-w-0">
                  <label className="font-medium text-[#525252]">Email address</label>
                  <input required type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex@creator.dev" className={INPUT_CLS} />
                </div>
              </div>

              <div>
                <label className="font-medium text-[#525252]">
                  Custom handle (<span className="font-mono">?via=</span>)
                </label>
                <input
                  maxLength={32}
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="alexkim"
                  className={`${INPUT_CLS} font-mono`}
                />
                <div className="mt-2 font-mono text-xs [overflow-wrap:anywhere] text-[#737373]">
                  Preview: {program.product_url.replace(/\/+$/, '')}/?via=
                  <span className="font-medium text-[#171717]">{previewSlug}</span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="font-medium text-[#525252]">Payout method</label>
                  <select value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value)} className={INPUT_CLS}>
                    <option value="wise">Wise (USD / EUR / GBP)</option>
                    <option value="paypal">PayPal</option>
                    <option value="stripe_connect">Stripe Connect</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="font-medium text-[#525252]">Payout email or account</label>
                  <input maxLength={120} value={payoutDetails} onChange={(e) => setPayoutDetails(e.target.value)} placeholder="Defaults to your email" className={INPUT_CLS} />
                </div>
              </div>

              {error && (
                <div className="rounded-[8px] border border-[#DC2626]/20 bg-[#FAFAFA] px-3 py-2 text-xs text-[#DC2626]">
                  {error}
                </div>
              )}

              <button type="submit" disabled={submitting} className={`${BTN_PRIMARY} h-11 w-full px-4 text-sm`}>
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
