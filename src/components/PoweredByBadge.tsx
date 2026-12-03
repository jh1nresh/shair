import Link from 'next/link';

export function ShairMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="10" width="8" height="12" rx="2" fill="#111827" />
      <rect x="13" y="4" width="9" height="18" rx="2" fill="#1E3A8A" />
    </svg>
  );
}

export function PoweredByBadge({ hidden = false }: { hidden?: boolean }) {
  if (hidden) return null;
  return (
    <div className="mt-12 flex items-center justify-center">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-xs text-[#737373] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#171717]"
        title="Removable in Shair Cloud Pro / Enterprise Edition (ee/)"
      >
        <ShairMark className="h-4 w-4" />
        <span>
          Powered by <span className="font-medium text-[#171717]">Shair</span>
        </span>
        <span className="font-mono text-[#737373]">AGPL-3.0</span>
      </Link>
    </div>
  );
}
