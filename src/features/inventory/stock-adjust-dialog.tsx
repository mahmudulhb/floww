import { useEffect, useState } from 'react';
import type { MovementReason, Product } from '@/types';
import { MOVEMENT_REASON_LABELS } from '@/lib/calculations/stock';
import { useAdjustStock, withToast, useWorkspace } from '@/hooks/useData';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/inputs';
import { cn } from '@/lib/utils';

const IN_REASONS: MovementReason[] = ['stock_in', 'return', 'adjustment'];
const OUT_REASONS: MovementReason[] = ['stock_out', 'wastage', 'adjustment'];

/** Stock in / stock out with a reason — always creates an immutable movement record. */
export function StockAdjustDialog({
  open,
  onClose,
  product,
  initialDirection,
  suggestedQty,
}: {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  initialDirection: 'in' | 'out';
  /** Floww's reorder suggestion — prefills the quantity (still editable). */
  suggestedQty?: number | null;
}) {
  const adjustStock = useAdjustStock();
  const workspace = useWorkspace();
  const allowNegativeStock = workspace.data?.allowNegativeStock ?? false;
  const [direction, setDirection] = useState<'in' | 'out'>(initialDirection);
  const [quantity, setQuantity] = useState<string>('');
  const [reason, setReason] = useState<MovementReason>(initialDirection === 'in' ? 'stock_in' : 'stock_out');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDirection(initialDirection);
    setReason(initialDirection === 'in' ? 'stock_in' : 'stock_out');
    setQuantity(initialDirection === 'in' && suggestedQty && suggestedQty > 0 ? String(suggestedQty) : '');
    setNote('');
    setError(null);
  }, [open, initialDirection, suggestedQty]);

  if (!product) return null;

  const switchDirection = (dir: 'in' | 'out') => {
    setDirection(dir);
    setReason(dir === 'in' ? 'stock_in' : 'stock_out');
  };

  const qtyNum = Number(quantity.replace(/,/g, ''));
  const validQty = quantity !== '' && Number.isFinite(qtyNum) && qtyNum > 0;
  const projected = direction === 'in' ? product.currentStock + qtyNum : product.currentStock - qtyNum;
  // Honours the workspace policy — with negative stock allowed, going below zero is a
  // valid stock-out (it simply shows as out of stock afterwards).
  const wouldGoNegative = validQty && projected < 0 && !allowNegativeStock;

  const submit = async () => {
    setError(null);
    if (!validQty) {
      setError('Enter a quantity greater than zero.');
      return;
    }
    if (wouldGoNegative) {
      setError(`Not enough stock: only ${product.currentStock} ${product.unitLabel} available.`);
      return;
    }
    setSubmitting(true);
    try {
      await withToast(
        () =>
          adjustStock.mutateAsync({
            productId: product.id,
            delta: direction === 'in' ? qtyNum : -qtyNum,
            reason,
            note: note.trim() || null,
          }),
        `${direction === 'in' ? 'Stock in' : 'Stock out'} recorded: ${qtyNum} ${product.unitLabel} ${product.name}.`,
      );
      onClose();
    } catch {
      // toast shown
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Adjust stock — ${product.name}`}
      description={`${product.currentStock} ${product.unitLabel} currently in stock · SKU ${product.sku}`}
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button onClick={submit} loading={submitting} variant={direction === 'in' ? 'primary' : 'danger'}>
            {direction === 'in' ? 'Record stock in' : 'Record stock out'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Adjustment direction">
          {(['in', 'out'] as const).map((dir) => (
            <button
              key={dir}
              type="button"
              role="radio"
              aria-checked={direction === dir}
              onClick={() => switchDirection(dir)}
              className={cn(
                'rounded-xl border px-4 py-2.5 text-sm font-bold transition-colors',
                direction === dir
                  ? dir === 'in'
                    ? 'border-brand-300 bg-brand-50 text-brand-700'
                    : 'border-danger-100 bg-danger-50 text-danger-600'
                  : 'border-line bg-surface text-ink-soft hover:bg-canvas',
              )}
            >
              Stock {dir === 'in' ? 'in (+)' : 'out (−)'}
            </button>
          ))}
        </div>

        <Field
          label={`Quantity (${product.unitLabel})`}
          required
          error={error ?? undefined}
          hint={
            initialDirection === 'in' && suggestedQty && suggestedQty > 0
              ? `Prefilled with Floww's suggested reorder quantity (~${suggestedQty} ${product.unitLabel}) — edit it freely.`
              : undefined
          }
        >
          <Input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder={`e.g. 20`}
          />
        </Field>
        {validQty && (
          <p className={cn('text-xs font-semibold', wouldGoNegative ? 'text-danger-600' : 'text-ink-soft')}>
            New stock level: <span className="font-extrabold">{projected} {product.unitLabel}</span>
          </p>
        )}
        {direction === 'in' && validQty && !wouldGoNegative && (
          <p className={cn('text-xs font-semibold', projected >= product.reorderLevel ? 'text-brand-600' : 'text-amber-600')}>
            {projected >= product.reorderLevel
              ? `That clears the reorder level (${product.reorderLevel} ${product.unitLabel}) — stock well covered.`
              : `Still below the reorder level of ${product.reorderLevel} ${product.unitLabel} — consider adding more.`}
          </p>
        )}
        <Field label="Reason" required>
          <Select value={reason} onChange={(e) => setReason(e.target.value as MovementReason)}>
            {(direction === 'in' ? IN_REASONS : OUT_REASONS).map((r) => (
              <option key={r} value={r}>{MOVEMENT_REASON_LABELS[r]}</option>
            ))}
          </Select>
        </Field>
        <Field label="Note (optional)">
          <Textarea rows={2} placeholder="e.g. Supplier batch #12, courier damage…" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <p className="text-2xs text-ink-faint">Every adjustment creates an immutable movement record with date, time and reason.</p>
        {allowNegativeStock && (
          <p className="text-2xs text-ink-faint">This workspace allows stock to go below zero on stock-outs.</p>
        )}
      </div>
    </Dialog>
  );
}
