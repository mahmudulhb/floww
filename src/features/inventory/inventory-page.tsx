import { usePageTitle } from '@/hooks/usePageTitle';
import { useMoney } from '@/hooks/useMoney';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus, Package, PackageX, AlertTriangle, Boxes, Search, X, Pencil, Trash2, ArrowDownToLine, ArrowUpFromLine, Download, Layers } from 'lucide-react';
import type { Product } from '@/types';
import { localDateOfTimestamp, stockStatus, suggestedReorderQty, stockValueAtCost, STOCK_STATUS_LABELS, averageDailyOut, daysOfCover, formatRatePerDay } from '@/lib/calculations/stock';
import { fromMinor } from '@/lib/calculations/money';
import { downloadCSV } from '@/lib/download';
import { todayISO, addDaysISO } from '@/lib/date';


import { useDeleteProduct, useMovements, useProducts } from '@/hooks/useData';
import { Card, CardBody, CardHeader, PageHeader, StatCard, EmptyState, Skeleton, TableWrap, Chip, QueryErrorState } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/inputs';
import { StockStatusChip } from '@/components/ui/status-chips';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { ProductFormDialog } from './product-form-dialog';
import { StockAdjustDialog } from './stock-adjust-dialog';
import { MovementsList } from './movements-list';
import { matchesQuery } from '@/lib/utils';

type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';

/** Inventory module: products, reorder warnings, stock adjustments and movement history. */
export function InventoryPage() {
  usePageTitle('Inventory');
  const products = useProducts();
  const { fmt, fmtCompact } = useMoney();
  const movements = useMovements();
  const deleteProduct = useDeleteProduct();
  const [searchParams, setSearchParams] = useSearchParams();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [adjustFor, setAdjustFor] = useState<{ product: Product; direction: 'in' | 'out'; suggestedQty: number | null } | null>(null);
  const [historyFor, setHistoryFor] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');

  useEffect(() => {
    const productId = searchParams.get('product');
    if (productId && products.data) {
      const product = products.data.find((p) => p.id === productId);
      if (product) setHistoryFor(product);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, products.data, setSearchParams]);

  const all = useMemo(() => products.data ?? [], [products.data]);

  const summary = useMemo(() => {
    const low = all.filter((p) => stockStatus(p.currentStock, p.reorderLevel) === 'low_stock');
    const out = all.filter((p) => stockStatus(p.currentStock, p.reorderLevel) === 'out_of_stock');
    return {
      total: all.length,
      low: low.length,
      out: out.length,
      value: stockValueAtCost(all),
      lowProducts: [...low, ...out],
      // What the suggested reorder quantities would cost at current unit cost.
      reorderCost: [...low, ...out].reduce(
        (sum, p) => sum + suggestedReorderQty(p.currentStock, p.reorderLevel) * p.unitCost,
        0,
      ),
    };
  }, [all]);

  const categories = useMemo(() => Array.from(new Set(all.map((p) => p.category))).sort(), [all]);

  // Days-of-cover forecast: average units leaving the shelf per day over the
  // last 30 days, projected against current stock. Pure derivation — nothing
  // stored, nothing guessed when there is no usage data.
  const usageByProduct = useMemo(() => {
    const today = todayISO();
    const map = new Map<string, { avgOut: number | null; coverDays: number | null }>();
    for (const p of all) {
      const rows = (movements.data ?? []).filter((m) => m.productId === p.id);
      const avgOut = averageDailyOut(rows, 30, today);
      map.set(p.id, { avgOut, coverDays: daysOfCover(p.currentStock, avgOut) });
    }
    return map;
  }, [all, movements.data]);

  // Stock flow for the last 7 days: how much came in, went out, and what was lost.
  const weekFlow = useMemo(() => {
    // 7 calendar days INCLUDING today (today−6 … today) — the same window
    // convention as averageDailyOut's `-(windowDays - 1)` cutoff.
    const since = addDaysISO(todayISO(), -6);
    // Only products still active in the inventory — archived items have no current
    // unit cost here, so their movements would show up as ৳0 value and skew totals.
    const activeProductIds = new Set(all.map((p) => p.id));
    const rows = (movements.data ?? []).filter((m) => activeProductIds.has(m.productId) && localDateOfTimestamp(m.createdAt) >= since && m.reason !== 'initial');
    const unitCostOf = (productId: string) => all.find((p) => p.id === productId)?.unitCost ?? 0;
    let unitsIn = 0;
    let unitsOut = 0;
    let valueIn = 0;
    let valueOut = 0;
    let wastage = 0;
    for (const m of rows) {
      const cost = unitCostOf(m.productId);
      if (m.delta > 0) {
        unitsIn += m.delta;
        valueIn += m.delta * cost;
      } else {
        unitsOut += Math.abs(m.delta);
        valueOut += Math.abs(m.delta) * cost;
        if (m.reason === 'wastage') wastage += Math.abs(m.delta);
      }
    }
    return { count: rows.length, unitsIn, unitsOut, valueIn, valueOut, wastage };
  }, [movements.data, all]);

  // Where the stock value sits, per category.
  const valueByCategory = useMemo(
    () =>
      categories
        .map((c) => {
          const inCategory = all.filter((p) => p.category === c);
          return { category: c, value: stockValueAtCost(inCategory), count: inCategory.length };
        })
        .sort((a, b) => b.value - a.value),
    [categories, all],
  );
  const maxCategoryValue = valueByCategory[0]?.value ?? 0;

  const filtered = useMemo(() => {
    const q = query.trim();
    return all.filter((p) => {
      if (q && !(matchesQuery(p.name, q) || matchesQuery(p.sku, q))) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (stockFilter !== 'all' && stockStatus(p.currentStock, p.reorderLevel) !== stockFilter) return false;
      return true;
    });
  }, [all, query, categoryFilter, stockFilter]);

  const activeFilters = query !== '' || categoryFilter !== 'all' || stockFilter !== 'all';

  // Export what you see: the current filtered product list as CSV.
  const exportCSV = () => {
    const rows = filtered.map((p) => ({
      name: p.name,
      sku: p.sku,
      category: p.category,
      unit: p.unitLabel,
      stock: p.currentStock,
      reorder_level: p.reorderLevel,
      unit_cost: fromMinor(p.unitCost),
      selling_price: fromMinor(p.sellingPrice),
      stock_value_at_cost: fromMinor(p.currentStock * p.unitCost),
      status: STOCK_STATUS_LABELS[stockStatus(p.currentStock, p.reorderLevel)],
    }));
    downloadCSV(`floww-products-${todayISO()}.csv`, rows);
    toast.success(`${rows.length} products exported to CSV.`);
  };

  return (
    <>
      <PageHeader
        title="Inventory"
        actions={
          <span className="inline-flex items-center gap-2">
            <Button variant="outline" disabled={filtered.length === 0} onClick={exportCSV}>
              <Download className="h-4 w-4" aria-hidden /> Export CSV
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden /> Add product
            </Button>
          </span>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Products" value={String(summary.total)} tone="neutral" icon={<Boxes className="h-5 w-5" aria-hidden />} loading={products.isLoading} />
        <StatCard
          label="Low stock"
          value={String(summary.low)}
          hint="At or below reorder level"
          tone={summary.low > 0 ? 'amber' : 'green'}
          icon={<AlertTriangle className="h-5 w-5" aria-hidden />}
          loading={products.isLoading}
          onClick={() => setStockFilter(summary.low > 0 ? 'low_stock' : 'all')}
        />
        <StatCard
          label="Out of stock"
          value={String(summary.out)}
          hint="Needs restocking urgently"
          tone={summary.out > 0 ? 'red' : 'green'}
          icon={<PackageX className="h-5 w-5" aria-hidden />}
          loading={products.isLoading}
          onClick={() => setStockFilter(summary.out > 0 ? 'out_of_stock' : 'all')}
        />
        <StatCard label="Stock value (at cost)" value={fmtCompact(summary.value)} hint="Current stock × unit cost" tone="blue" icon={<Package className="h-5 w-5" aria-hidden />} loading={products.isLoading} />
      </div>

      {summary.lowProducts.length > 0 && (
        <Card className="mt-6 border-amber-100">
          <CardHeader
            title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden /> Reorder list</span>}
            subtitle={`${summary.low + summary.out} product${summary.low + summary.out === 1 ? '' : 's'} at or below reorder level · full suggested reorder ≈ ${fmtCompact(summary.reorderCost)} at cost`}
            actions={<Button size="sm" variant="outline" onClick={() => setStockFilter('all')}>Show all</Button>}
          />
          <CardBody className="space-y-2">
            {summary.lowProducts.map((p) => {
              const status = stockStatus(p.currentStock, p.reorderLevel);
              const suggested = suggestedReorderQty(p.currentStock, p.reorderLevel);
              return (
                <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-canvas/50 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{p.name}</p>
                    <p className="text-xs text-ink-soft">
                      {p.currentStock} {p.unitLabel} in stock · reorder at {p.reorderLevel} {p.unitLabel}
                      {status === 'out_of_stock' && <span className="ml-1 font-bold text-danger-600">— out of stock</span>}
                    </p>
                  </div>
                  <Chip tone={status === 'out_of_stock' ? 'red' : 'amber'}>
                    suggest ~{suggested} {p.unitLabel} ≈ {fmtCompact(suggested * p.unitCost)}
                  </Chip>
                  {(() => {
                    const usage = usageByProduct.get(p.id);
                    if (!usage || usage.coverDays === null) return null;
                    return (
                      <span
                        className="hidden sm:inline-flex"
                        title={`Average usage of the last 30 days: ${usage.avgOut !== null ? `${formatRatePerDay(usage.avgOut)} ${p.unitLabel}/day` : '—'}`}
                      >
                        <Chip tone={usage.coverDays <= 7 ? 'red' : 'blue'}>
                          {usage.coverDays <= 7 ? `runs out in ≈${usage.coverDays}d` : `≈${usage.coverDays}d of cover`}
                        </Chip>
                      </span>
                    );
                  })()}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setAdjustFor({ product: p, direction: 'in', suggestedQty: suggested })}
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden /> Restock
                  </Button>
                </div>
              );
            })}
          </CardBody>
        </Card>
      )}

      {/* Weekly stock flow + value by category */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Stock flow — last 7 days"
            subtitle="Every adjustment, delivery and sale recorded in this workspace"
          />
          <CardBody className="space-y-3">
            {movements.isLoading ? (
              <>
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </>
            ) : weekFlow.count === 0 ? (
              <p className="rounded-xl border border-line bg-canvas/50 px-4 py-3 text-sm text-ink-soft">
                No stock movements in the last 7 days. Stock in and stock out entries will appear here so you can see how fast products move.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-brand-100 bg-brand-50/50 px-4 py-3">
                    <p className="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wide text-brand-700">
                      <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden /> Stock in
                    </p>
                    <p className="mt-1 text-lg font-extrabold tabular-nums text-ink">{weekFlow.unitsIn}</p>
                    <p className="text-xs text-ink-soft">≈ {fmtCompact(weekFlow.valueIn)} at cost</p>
                  </div>
                  <div className="rounded-xl border border-danger-100 bg-danger-50/40 px-4 py-3">
                    <p className="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wide text-danger-600">
                      <ArrowUpFromLine className="h-3.5 w-3.5" aria-hidden /> Stock out
                    </p>
                    <p className="mt-1 text-lg font-extrabold tabular-nums text-ink">{weekFlow.unitsOut}</p>
                    <p className="text-xs text-ink-soft">
                      ≈ {fmtCompact(weekFlow.valueOut)} at cost
                      {weekFlow.wastage > 0 && <span className="font-bold text-danger-600"> · {weekFlow.wastage} wasted</span>}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-ink-faint">
                  {weekFlow.unitsOut > 0 && weekFlow.unitsIn === 0
                    ? 'More is leaving than arriving — check the reorder list above before stock runs dry.'
                    : weekFlow.unitsIn > 0 && weekFlow.unitsOut === 0
                      ? 'Stock is building up with nothing going out — worth checking how sales are moving.'
                      : 'Open a product’s history (click its name) to see every movement line by line.'}
                </p>
              </>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Stock value by category"
            subtitle="Where your money is parked, at cost price"
          />
          <CardBody>
            {products.isLoading ? (
              <>
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </>
            ) : (
              <div className="space-y-2.5">
                {valueByCategory.map(({ category, value, count }) => {
                  const pct = maxCategoryValue > 0 ? Math.round((value / maxCategoryValue) * 100) : 0;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setCategoryFilter(category)}
                      className="group block w-full text-left"
                      aria-label={`Show ${category} products`}
                    >
                      <span className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink transition-colors group-hover:text-brand-600">
                          {category} <span className="font-normal text-ink-faint">· {count} product{count === 1 ? '' : 's'}</span>
                        </span>
                        <span className="tabular-nums text-ink-soft">{fmtCompact(value)}</span>
                      </span>
                      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-canvas ring-1 ring-inset ring-line/60">
                        <span className="block h-full rounded-full bg-brand-400 transition-all group-hover:bg-brand-500" style={{ width: `${pct}%` }} />
                      </span>
                    </button>
                  );
                })}
                <p className="flex items-start gap-1.5 pt-1 text-2xs text-ink-faint">
                  <Layers className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                  Total across all categories: {fmtCompact(summary.value)} at cost — click a category to filter the table.
                </p>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden />
            <Input aria-label="Search products" placeholder="Search product or SKU…" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Select aria-label="Filter by category" className="w-auto min-w-[150px]" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Select aria-label="Filter by stock status" className="w-auto min-w-[150px]" value={stockFilter} onChange={(e) => setStockFilter(e.target.value as StockFilter)}>
            <option value="all">All stock levels</option>
            {Object.entries(STOCK_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
          {activeFilters && (
            <Button variant="ghost" size="sm" onClick={() => { setQuery(''); setCategoryFilter('all'); setStockFilter('all'); }}>
              <X className="h-3.5 w-3.5" aria-hidden /> Clear
            </Button>
          )}
          <span className="ml-auto text-xs text-ink-faint">{filtered.length} of {all.length}</span>
        </div>

          {products.isError ? (
            <CardBody>
              <QueryErrorState onRetry={() => void products.refetch()} />
            </CardBody>
          ) : products.isLoading ? (
          <CardBody className="space-y-3">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
          </CardBody>
        ) : filtered.length === 0 ? (
          <CardBody>
            <EmptyState
              icon={<Package className="h-6 w-6" aria-hidden />}
              title={activeFilters ? 'No products match these filters' : 'No products yet'}
              description={activeFilters ? 'Try clearing the search or filters.' : undefined}
              action={!activeFilters ? (
                <Button onClick={() => { setEditing(null); setFormOpen(true); }}>
                  <Plus className="h-4 w-4" aria-hidden /> Add product
                </Button>
              ) : undefined}
            />
          </CardBody>
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <th className="floww-th">Product</th>
                <th className="floww-th">SKU</th>
                <th className="floww-th">Category</th>
                <th className="floww-th text-right">Stock</th>
                <th className="floww-th text-right" title="Days until stock runs out at the average daily usage of the last 30 days">Cover</th>
                <th className="floww-th text-right">Reorder at</th>
                <th className="floww-th text-right">Unit cost</th>
                <th className="floww-th text-right">Selling price</th>
                <th className="floww-th">Status</th>
                <th className="floww-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="floww-table-row">
                  <td className="floww-td">
                    <button type="button" className="font-bold text-ink hover:text-brand-600 hover:underline underline-offset-2" onClick={() => setHistoryFor(p)}>
                      {p.name}
                    </button>
                  </td>
                  <td className="floww-td font-mono text-xs text-ink-soft">{p.sku}</td>
                  <td className="floww-td">{p.category}</td>
                  <td className={`floww-td text-right font-bold tabular-nums ${p.currentStock <= 0 ? 'text-danger-600' : p.currentStock <= p.reorderLevel ? 'text-amber-600' : ''}`}>
                    {p.currentStock} {p.unitLabel}
                  </td>
                  <td
                    className={`floww-td text-right tabular-nums ${(() => {
                      const usage = usageByProduct.get(p.id);
                      if (!usage || usage.coverDays === null) return 'text-ink-faint';
                      return usage.coverDays <= 7 ? 'font-bold text-danger-600' : 'text-ink-soft';
                    })()}`}
                    title="Days until stock runs out at the average daily usage of the last 30 days"
                  >
                    {(() => {
                      const usage = usageByProduct.get(p.id);
                      if (!usage || usage.coverDays === null) return '—';
                      return `≈${usage.coverDays}d`;
                    })()}
                  </td>
                  <td className="floww-td text-right tabular-nums text-ink-soft">{p.reorderLevel}</td>
                  <td className="floww-td text-right tabular-nums">{fmt(p.unitCost)}</td>
                  <td className="floww-td text-right tabular-nums">{fmt(p.sellingPrice)}</td>
                  <td className="floww-td"><StockStatusChip status={stockStatus(p.currentStock, p.reorderLevel)} /></td>
                  <td className="floww-td">
                    <span className="inline-flex items-center gap-1">
                      <Button size="sm" variant="ghost" aria-label={`Stock in ${p.name}`} onClick={() => setAdjustFor({ product: p, direction: 'in', suggestedQty: p.currentStock <= p.reorderLevel ? suggestedReorderQty(p.currentStock, p.reorderLevel) : null })}>
                        <ArrowDownToLine className="h-4 w-4" aria-hidden />
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Stock out ${p.name}`} onClick={() => setAdjustFor({ product: p, direction: 'out', suggestedQty: null })}>
                        <ArrowUpFromLine className="h-4 w-4" aria-hidden />
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => { setEditing(p); setFormOpen(true); }}>
                        <Pencil className="h-4 w-4" aria-hidden />
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Archive ${p.name}`} onClick={() => setDeleting(p)}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <ProductFormDialog open={formOpen} onClose={() => setFormOpen(false)} initial={editing} />

      <StockAdjustDialog open={adjustFor !== null} onClose={() => setAdjustFor(null)} product={adjustFor?.product ?? null} initialDirection={adjustFor?.direction ?? 'in'} suggestedQty={adjustFor?.suggestedQty ?? null} />

      <Dialog open={historyFor !== null} onClose={() => setHistoryFor(null)} title={historyFor ? `Stock history — ${historyFor.name}` : 'Stock history'} description={historyFor ? `Current stock: ${historyFor.currentStock} ${historyFor.unitLabel} · reorder level ${historyFor.reorderLevel}` : undefined} size="md">
        {historyFor && (
          <MovementsList
            movements={(movements.data ?? []).filter((m) => m.productId === historyFor.id)}
            products={all}
            productIdFilter={historyFor.id}
          />
        )}
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Archive product?"
        message={`“${deleting?.name ?? ''}” will be archived and hidden from your inventory lists. Its stock movement history is kept. This action cannot be undone from the app.`}
        confirmLabel="Archive product"
        onConfirm={async () => {
          if (deleting) await deleteProduct.mutateAsync(deleting.id);
        }}
      />
    </>
  );
}
