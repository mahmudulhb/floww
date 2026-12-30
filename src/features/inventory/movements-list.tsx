import { useMemo, useState } from 'react';
import { History } from 'lucide-react';
import type { Product, StockMovement } from '@/types';
import { MOVEMENT_REASON_LABELS } from '@/lib/calculations/stock';
import { formatDateTime } from '@/lib/date';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/inputs';
import { EmptyState, Chip } from '@/components/ui/primitives';

const REASONS = Object.keys(MOVEMENT_REASON_LABELS) as Array<StockMovement['reason']>;
const VISIBLE_CAP = 25;

/** Immutable stock movement history — newest first, filterable by reason, capped with a show-all toggle. */
export function MovementsList({
  movements,
  products,
  productIdFilter,
}: {
  movements: StockMovement[];
  products: Product[];
  productIdFilter?: string;
}) {
  const [reasonFilter, setReasonFilter] = useState<'all' | StockMovement['reason']>('all');
  const [showAll, setShowAll] = useState(false);

  const relevantCount = useMemo(
    () => (productIdFilter ? movements.filter((m) => m.productId === productIdFilter) : movements).length,
    [movements, productIdFilter],
  );

  const rows = useMemo(() => {
    const relevant = productIdFilter ? movements.filter((m) => m.productId === productIdFilter) : movements;
    const filteredByReason = reasonFilter === 'all' ? relevant : relevant.filter((m) => m.reason === reasonFilter);
    return [...filteredByReason]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)) // newest first
      .map((m) => ({
        ...m,
        productName: products.find((p) => p.id === m.productId)?.name ?? 'Removed product',
      }));
  }, [movements, products, productIdFilter, reasonFilter]);

  if (relevantCount === 0) {
    return (
      <EmptyState
        compact
        icon={<History className="h-5 w-5" aria-hidden />}
        title="No stock movements yet"
        description="Every adjustment is kept."
      />
    );
  }

  const visible = showAll ? rows : rows.slice(0, VISIBLE_CAP);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-1 pb-2">
        <Select
          aria-label="Filter by reason"
          className="!w-auto !py-1.5 text-xs"
          value={reasonFilter}
          onChange={(e) => setReasonFilter(e.target.value as 'all' | StockMovement['reason'])}
        >
          <option value="all">All reasons</option>
          {REASONS.map((r) => (
            <option key={r} value={r}>{MOVEMENT_REASON_LABELS[r]}</option>
          ))}
        </Select>
        <span className="text-2xs text-ink-faint">
          {showAll ? rows.length : Math.min(VISIBLE_CAP, rows.length)} of {rows.length} · newest first
        </span>
        {rows.length > VISIBLE_CAP && (
          <Button size="sm" variant="ghost" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show latest only' : `Show all ${rows.length}`}
          </Button>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyState
          compact
          icon={<History className="h-5 w-5" aria-hidden />}
          title="No movements for this reason"
          description="Pick another reason, or switch back to “All reasons”."
        />
      ) : (
        <ul className="divide-y divide-line">
          {visible.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-2.5">
              <span
                className={`flex h-8 min-w-14 items-center justify-center rounded-lg px-2 text-sm font-extrabold tabular-nums ${
                  m.delta >= 0 ? 'bg-brand-50 text-brand-700' : 'bg-danger-50 text-danger-600'
                }`}
              >
                {m.delta >= 0 ? `+${m.delta}` : m.delta}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">
                  {!productIdFilter && <span className="text-ink-soft">{m.productName} · </span>}
                  {MOVEMENT_REASON_LABELS[m.reason]}
                </span>
                {m.note && <span className="block truncate text-xs text-ink-faint">{m.note}</span>}
              </span>
              <time className="text-xs text-ink-faint">{formatDateTime(m.createdAt)}</time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function MovementReasonChip({ reason }: { reason: StockMovement['reason'] }) {
  return <Chip tone="gray">{MOVEMENT_REASON_LABELS[reason]}</Chip>;
}
