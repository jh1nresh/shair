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
      {/* Swiss precision orthogonal revenue-split conduits */}
      <path
        d="M7 12H11.5V8C11.5 7.17157 12.1716 6.5 13 6.5H16M11.5 12V16C11.5 16.8284 12.1716 17.5 13 17.5H16"
        stroke="#111827"
        strokeWidth="2"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
      {/* Primary incoming payment slate bar */}
      <rect x="2" y="4" width="6" height="16" rx="1.75" fill="#111827" />
      {/* Two alpine-cobalt partner split nodes */}
      <rect x="15" y="3" width="7" height="7" rx="1.75" fill="#1E3A8A" />
      <rect x="15" y="14" width="7" height="7" rx="1.75" fill="#1E3A8A" />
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
