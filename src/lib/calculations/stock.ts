import type { MovementReason, StockStatus } from '@/types';
import { addDaysISO, localDateOfTimestamp } from '@/lib/date';

export { localDateOfTimestamp };

/**
 * Inventory business logic — pure functions, unit tested.
 *
 * Stock quantities are numbers (pcs/kg/box are all unit-labelled); money is minor units.
 * Status is derived, never stored: a product is low/out purely from stock vs reorder level.
 */

export function stockStatus(currentStock: number, reorderLevel: number): StockStatus {
  if (currentStock <= 0) return 'out_of_stock';
  if (currentStock <= reorderLevel) return 'low_stock';
  return 'in_stock';
}

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  in_stock: 'In stock',
  low_stock: 'Low stock',
  out_of_stock: 'Out of stock',
};

export const MOVEMENT_REASON_LABELS: Record<MovementReason, string> = {
  initial: 'Opening stock',
  stock_in: 'Stock in',
  stock_out: 'Stock out',
  adjustment: 'Correction',
  wastage: 'Wastage/damage',
  return: 'Customer return',
  sale: 'Sale (invoice)',
};

/**
 * Suggested reorder quantity:
 *   max(reorderLevel × 2 − currentStock, reorderLevel)
 * This restores a healthy buffer of roughly 2× the reorder level, never less than
 * the reorder level itself. It is a *suggestion* — the user edits it before acting.
 */
export function suggestedReorderQty(currentStock: number, reorderLevel: number): number {
  return Math.max(reorderLevel * 2 - currentStock, reorderLevel);
}

/**
 * Guard against stock going below zero (unless the workspace explicitly allows it).
 * Returns an error message when the adjustment is not allowed.
 */
export function validateStockAdjustment(
  currentStock: number,
  delta: number,
  allowNegative: boolean,
): string | null {
  if (!Number.isFinite(delta) || delta === 0) return 'Quantity change must not be zero.';
  const next = currentStock + delta;
  if (!allowNegative && next < 0) {
    return `Not enough stock: only ${currentStock} available.`;
  }
  return null;
}

/** Estimated stock value at cost (minor units): Σ stock × unit cost. */
export function stockValueAtCost(
  products: ReadonlyArray<{ currentStock: number; unitCost: number }>,
): number {
  return Math.round(products.reduce((acc, p) => acc + p.currentStock * p.unitCost, 0));
}

/* --------------------------- Days-of-cover forecast ------------------------- */

export interface UsageMovement {
  /** Signed quantity; negative deltas consume stock. */
  delta: number;
  /** ISO timestamp of the movement. */
  createdAt: string;
}

/**
 * Average units leaving stock per day over the trailing `windowDays` calendar
 * days (including today). Every negative delta counts as consumption — stock
 * out, wastage and negative corrections all deplete what you can sell. Returns
 * null when nothing left the shelf in the window: there is no usage to project.
 */
export function averageDailyOut(
  movements: ReadonlyArray<UsageMovement>,
  windowDays: number,
  today: string,
): number | null {
  if (!Number.isFinite(windowDays) || windowDays <= 0) return null;
  const cutoff = addDaysISO(today, -(windowDays - 1));
  let out = 0;
  for (const m of movements) {
    const day = localDateOfTimestamp(m.createdAt);
    if (day < cutoff || day > today) continue;
    if (m.delta < 0) out += -m.delta;
  }
  if (out <= 0) return null;
  return out / windowDays;
}

/**
 * Whole days the current stock should last at the given consumption rate.
 * Null when there is no measurable usage (or no stock) — an honest "unknown"
 * beats a misleading ∞.
 */
export function daysOfCover(currentStock: number, avgDailyOut: number | null): number | null {
  if (avgDailyOut === null || avgDailyOut <= 0 || currentStock <= 0) return null;
  return Math.floor(currentStock / avgDailyOut);
}

/** "2.5" — one decimal, stable formatting for per-day usage labels. */
export function formatRatePerDay(rate: number): string {
  return (Math.round(rate * 10) / 10).toFixed(1);
}

/* ------------------- Invoice-driven stock deduction ------------------------- */

/** A product-linked invoice line (only lines with a productId touch stock). */
export interface ProductLine {
  productId: string;
  quantity: number;
}

/**
 * Net stock change per product between two sets of invoice lines.
 * negative delta → stock goes OUT (sale); positive → stock comes BACK
 * (a sent invoice's line was reduced or removed). Lines without a
 * productId (free-text/custom items) never touch stock.
 */
export function invoiceStockDeltas(
  before: ReadonlyArray<ProductLine>,
  after: ReadonlyArray<ProductLine>,
): Array<{ productId: string; delta: number }> {
  const net = new Map<string, number>();
  for (const line of after) {
    if (!line.productId) continue;
    net.set(line.productId, (net.get(line.productId) ?? 0) + line.quantity);
  }
  for (const line of before) {
    if (!line.productId) continue;
    net.set(line.productId, (net.get(line.productId) ?? 0) - line.quantity);
  }
  return [...net.entries()]
    .filter(([, delta]) => delta !== 0)
    .map(([productId, delta]) => ({ productId, delta: -delta }));
}

/**
 * Can these invoice lines be deducted without going below zero?
 * `committed` is the quantity ALREADY deducted for this invoice (a sent
 * invoice being edited) — the product's currentStock already reflects it,
 * so only the NET change must fit. Returns an error message naming the
 * first offending product, or null when everything fits.
 */
export function validateInvoiceStock(
  lines: ReadonlyArray<ProductLine>,
  products: ReadonlyArray<{ id: string; name: string; currentStock: number; unitLabel: string }>,
  allowNegative: boolean,
  committed: ReadonlyArray<ProductLine> = [],
): string | null {
  if (allowNegative) return null;
  const deltas = invoiceStockDeltas(committed, lines); // net required change
  for (const { productId, delta } of deltas) {
    if (delta >= 0) continue; // adding stock back — always fine
    const product = products.find((p) => p.id === productId);
    if (!product) continue; // unknown id — the DB guard will reject if forged
    const next = product.currentStock + delta;
    if (next < 0) {
      return `Not enough stock for “${product.name}”: only ${product.currentStock} ${product.unitLabel} left, the invoice needs ${Math.abs(delta)}.`;
    }
  }
  return null;
}
