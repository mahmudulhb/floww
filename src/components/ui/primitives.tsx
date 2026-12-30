import { Button } from './button';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/* --------------------------------- Card ----------------------------------- */

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('floww-card', className)}>{children}</div>;
}

export function CardHeader({ title, subtitle, actions, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5', className)}>
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-ink-soft">{subtitle}</p>}
      </div>
      {/* min-w-0 + flex-wrap (NOT shrink-0): several stat chips are
          whitespace-nowrap, so a no-shrink actions row wider than the card
          pushed the whole page ~200px sideways on phones. Wrapping only kicks
          in when the chips do not fit on one line. */}
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function CardBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('px-4 py-4 sm:px-5', className)}>{children}</div>;
}

/* ------------------------------ Status chips ------------------------------ */

export type ChipTone = 'green' | 'amber' | 'red' | 'blue' | 'gray' | 'violet';

const chipTones: Record<ChipTone, string> = {
  green: 'bg-brand-50 text-brand-700 border-brand-100',
  amber: 'bg-amber-50 text-amber-700 border-amber-100',
  red: 'bg-danger-50 text-danger-600 border-danger-100',
  blue: 'bg-info-50 text-info-500 border-info-100',
  gray: 'bg-canvas text-ink-soft border-line',
  violet: 'bg-violet-50 text-violet-700 border-violet-100',
};

export function Chip({ children, tone = 'gray', dot, className }: { children: ReactNode; tone?: ChipTone; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-2xs font-semibold', chipTones[tone], className)}>
      {dot && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/* -------------------------------- Skeleton -------------------------------- */

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn('animate-shimmer rounded-lg bg-[linear-gradient(110deg,#eef1ee_45%,#f6f8f6_50%,#eef1ee_55%)] bg-[length:200%_100%]', className)}
    />
  );
}

/* ------------------------------- Empty state ------------------------------ */

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', compact ? 'gap-2 py-8' : 'gap-3 py-14')}>
      {icon && (
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-500" aria-hidden>
          {icon}
        </div>
      )}
      <div>
        <p className="text-sm font-bold text-ink">{title}</p>
        {description && <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/* ------------------------------ Query error ------------------------------- */

/** Shown when a data request failed, so an error is never mistaken for "no records". */
export function QueryErrorState({
  title = 'Could not load your data',
  error,
  onRetry,
}: {
  title?: string;
  error?: unknown;
  onRetry?: () => void;
}) {
  const message = error instanceof Error && error.message ? error.message : 'Check your connection and try again.';
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-between gap-3 rounded-xl border border-danger-100 bg-danger-50/50 px-4 py-5 text-center sm:flex-row sm:text-left"
    >
      <div className="min-w-0">
        <p className="text-sm font-bold text-danger-600">{title}</p>
        <p className="mt-0.5 break-words text-xs text-ink-soft">{message}</p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/* --------------------------------- Table ---------------------------------- */

export function TableWrap({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('w-full overflow-x-auto scrollbar-thin', className)}>
      <table className="w-full min-w-[640px] border-collapse">{children}</table>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm text-ink-soft">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

/* --------------------------------- StatCard -------------------------------- */

export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
  onClick,
  icon,
  loading,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue';
  onClick?: () => void;
  icon?: ReactNode;
  loading?: boolean;
}) {
  const toneRing: Record<string, string> = {
    neutral: 'hover:border-ink-faint/40',
    green: 'hover:border-brand-300',
    amber: 'hover:border-amber-100',
    red: 'hover:border-danger-100',
    blue: 'hover:border-info-100',
  };
  const iconTone: Record<string, string> = {
    neutral: 'bg-canvas text-ink-soft',
    green: 'bg-brand-50 text-brand-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-danger-50 text-danger-500',
    blue: 'bg-info-50 text-info-500',
  };
  const interactive = Boolean(onClick);
  const Wrapper = interactive ? 'button' : 'div';
  return (
    <Wrapper
      {...(interactive ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'group flex w-full items-start gap-3 rounded-xl border border-line bg-surface p-4 text-left shadow-soft transition-all',
        interactive && 'cursor-pointer hover:shadow-raised focus-visible:shadow-raised',
        toneRing[tone],
      )}
    >
      {icon && <div className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', iconTone[tone])} aria-hidden>{icon}</div>}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
        {loading ? (
          <div className="mt-1.5 h-7 w-24 animate-shimmer rounded bg-[linear-gradient(110deg,#eef1ee_45%,#f6f8f6_50%,#eef1ee_55%)] bg-[length:200%_100%]" aria-hidden />
        ) : (
          <p className="mt-1 truncate text-xl font-extrabold tracking-tight text-ink sm:text-2xl">{value}</p>
        )}
        {hint && !loading && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
      </div>
    </Wrapper>
  );
}

/* ------------------------------ Confirm dialog ---------------------------- */

export { ConfirmDialog } from './confirm-dialog';
