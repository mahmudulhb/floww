export function FlowwLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="Floww — Grow in a Flow">
      <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-brand-500 shadow-soft">
        <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden>
          <path d="M8 9h16M8 16h11M8 23h7" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[17px] font-extrabold tracking-tight text-ink">Floww</span>
          <span className="text-[10px] font-semibold text-ink-faint">Grow in a Flow</span>
        </span>
      )}
    </span>
  );
}
