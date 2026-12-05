# Shair — Design System & UI Craft Contract

Swiss financial precision across Ink Light (marketing) and Graphite Light (console & partner portal).

## Color & Typography Tokens

- **Landing (Ink Light)**: Page `#F5F7FA`, Card `#FFFFFF`, Raised `#ECEFF4`, Primary `#111827`, Secondary `#4B5565`, Muted `#6B7487`, Hairline `rgba(17,24,39,0.08)`
- **App & Portal (Graphite Light)**: Page `#FAFAFA`, Card `#FFFFFF`, Raised `#F4F4F5`, Primary `#171717`, Secondary `#525252`, Muted `#737373`, Hairline `rgba(23,23,23,0.08)`
- **Single Brand Accent**: Alpine Cobalt `#1E3A8A` (hover `#172E6E`)
- **Semantic Status**: Positive `#16A34A`, Negative/Fraud `#DC2626`
- **Fonts**: `IBM Plex Sans` (`--font-sans`) + `IBM Plex Mono` (`--font-mono`). Never import `Inter` or `Roboto`.

## Durable `/polish` Rules (5 Sequential Gates)

1. **Data Resilience (`break-ui`)**
   - Every flex/grid text container carries `min-w-0`; long emails/URLs use `truncate` (with `title`) or `break-words [overflow-wrap:anywhere]`.
   - Stat card figures use `clamp(1.35rem, 2vw, 1.75rem)` + `tabular-nums`; chart Y-axis uses compact `$k`/`$M` formatting so `$99,999,999` never clips.
   - Every list surface (top partners, directory, commissions, payouts, fraud log, programs) renders an explicit empty state at 0 rows.
2. **Layout Stability (`fix-layout-shift`)**
   - Copy buttons use `<CopyButton>` with fixed `min-w-*` (`min-w-[88px]` / `min-w-[152px]`) so toggling `Copy` ↔ `Copied` shifts by `0px`.
   - Loading states reserve card/KPI skeleton dimensions; all numeric values use `tabular-nums`; hero `<img>` and `<ShairMark>` specify explicit `width`/`height`.
3. **Mobile Native (`mobile-native`)**
   - App shells use `min-h-dvh` (`100dvh`), `viewport-fit=cover`, and `env(safe-area-inset-bottom)` on page footers and floating toasts.
   - Touch inputs enforce `font-size: 16px` under `@media (pointer: coarse)` (preventing iOS Safari auto-zoom without disabling pinch-zoom).
   - Global `-webkit-tap-highlight-color: transparent`, `touch-action: manipulation` on buttons/links, `user-select: none` on controls only, and `@media (hover: hover) and (pointer: fine)` gating on hover styles.
4. **Motion Discipline (`review-animations`)**
   - Custom ease-out `--ease-shair: cubic-bezier(0.22, 1, 0.36, 1)`; UI durations `<= 260ms`; zero `transition-all` (mechanically enforced in `tests/repo-invariants.test.ts`).
   - Comprehensive `@media (prefers-reduced-motion: reduce)` eliminates movement while preserving immediate state clarity.
5. **Tactile Craft (`emil-design-eng`)**
   - Shared `BTN_PRIMARY` / `BTN_SECONDARY` primitives apply `active:scale-[0.98]` press feedback and crisp `focus-visible` Alpine Cobalt rings (`rgba(30,58,138,0.45)`).
