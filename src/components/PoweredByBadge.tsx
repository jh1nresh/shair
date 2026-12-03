import Link from 'next/link';

export function ShairMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="28" height="28" rx="7" fill="#121417" />
      <path
        d="M8.5 18.5L19.5 7.5M19.5 7.5H12.5M19.5 7.5V14.5"
        stroke="#34D399"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 10.5L13.5 15.5"
        stroke="#FAF9F6"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.7"
      />
      <circle cx="19.5" cy="19.5" r="2.2" fill="#34D399" />
    </svg>
  );
}

export function PoweredByBadge({ hidden = false }: { hidden?: boolean }) {
  if (hidden) return null;
  return (
    <div className="mt-10 flex items-center justify-center">
      <Link
        href="/"
        className="group inline-flex items-center gap-2 rounded-full border border-[#E5E2DC] bg-white px-3.5 py-1.5 text-xs text-[#4B5563] shadow-[0_1px_2px_rgba(18,20,23,0.04)] transition hover:border-emerald-300 hover:text-[#121417]"
        title="Removable in Shair Cloud Pro / Enterprise Edition (ee/)"
      >
        <ShairMark className="w-4 h-4" />
        <span>
          Powered by <strong className="font-semibold text-[#121417]">Shair</strong>
        </span>
        <span className="rounded bg-[#F3F1EC] px-1.5 py-0.5 font-mono text-[10px] text-[#71717A] group-hover:bg-emerald-50 group-hover:text-emerald-700">
          AGPL-3.0
        </span>
      </Link>
    </div>
  );
}
