'use client';

import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

export const CARD_CLS =
  'rounded-[12px] border border-[#171717]/8 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]';

export const INPUT_CLS =
  'mt-2 h-10 w-full min-w-0 rounded-[8px] border border-[#171717]/12 bg-[#FAFAFA] px-3 text-base sm:text-sm text-[#171717] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/25';

export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 rounded-[8px] bg-[#1E3A8A] font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#172E6E] active:scale-[0.98] disabled:opacity-60';

export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 rounded-[8px] border border-[#171717]/10 bg-white font-medium text-[#171717] transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#F4F4F5] active:scale-[0.98] disabled:opacity-50';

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

export function StatusLabel({ status }: { status: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-[#525252]">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[status] || 'bg-[#A3A3A3]'}`} />
      <span className="capitalize">{status}</span>
    </span>
  );
}

export function StatCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string | number;
  sub: ReactNode;
}) {
  return (
    <div className={`${CARD_CLS} min-w-0 p-5`}>
      <div className="truncate text-xs text-[#737373]">{label}</div>
      <div
        className="mt-3 truncate font-mono text-[clamp(1.35rem,2vw,1.75rem)] font-medium leading-none tracking-[-0.02em] tabular-nums text-[#171717]"
        title={String(value)}
      >
        {value}
      </div>
      <div className="mt-3 truncate text-xs tabular-nums text-[#737373]">{sub}</div>
    </div>
  );
}

export function CopyButton({
  text,
  label = 'Copy',
  minWidthClass = 'min-w-[88px]',
  variant = 'secondary',
  className = '',
  onError,
}: {
  text: string;
  label?: string;
  minWidthClass?: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  className?: string;
  onError?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onError?.();
    }
  }

  const base =
    variant === 'primary'
      ? `${BTN_PRIMARY} h-9 px-3 text-xs`
      : variant === 'ghost'
        ? 'inline-flex h-7 items-center justify-center gap-1 rounded-[6px] px-2 text-xs font-medium text-[#1E3A8A] transition-[color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#172E6E] active:scale-[0.98]'
        : `${BTN_SECONDARY} h-8 px-3 text-xs`;

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`${base} ${minWidthClass} shrink-0 whitespace-nowrap ${className}`}
    >
      {copied ? (
        <Check
          className={`h-3.5 w-3.5 shrink-0 ${variant === 'primary' ? 'text-white' : 'text-[#16A34A]'}`}
          strokeWidth={1.75}
        />
      ) : (
        <Copy
          className={`h-3.5 w-3.5 shrink-0 ${variant === 'primary' ? 'text-white' : 'text-[#737373]'}`}
          strokeWidth={1.5}
        />
      )}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  );
}
