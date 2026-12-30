import { usePageTitle } from '@/hooks/usePageTitle';
import { useMoney } from '@/hooks/useMoney';
import { useMemo, useState } from 'react';
import { Calculator, Copy, Pencil, Save, Trash2, RotateCcw, Info } from 'lucide-react';
import { toast } from 'sonner';
import type { PricingScenario } from '@/types';
import { computePricing, explainBreakEven, marginComparisonPoints } from '@/lib/calculations/pricing';
import { buildQuoteText } from '@/lib/calculations/reply';
import { formatCurrency } from '@/lib/formatters/currency';
import { fromMinor, toMinor } from '@/lib/calculations/money';
import { formatDate, localDateOfTimestamp, todayISO } from '@/lib/date';
import { useCreateScenario, useDeleteScenario, useScenarios, useUpdateScenario, useWorkspace, withToast } from '@/hooks/useData';
import { Card, CardBody, CardHeader, PageHeader, EmptyState, Chip, QueryErrorState, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/inputs';
import { MoneyInput } from '@/components/forms/money-input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CopyReplyButton } from '@/features/customers/reply-drafter';
import { cn } from '@/lib/utils';

/**
 * Pricing module: a working margin-based calculator (NOT markup) with break-even
 * analysis, instant scenario comparison and saveable scenarios.
 */

interface CalculatorState {
  productName: string;
  unitVariableCost: number | ''; // minor
  fixedCosts: number | ''; // minor
  targetMarginPct: number | ''; // percent points
  plannedVolume: number | '';
}

const EMPTY_STATE: CalculatorState = { productName: '', unitVariableCost: '', fixedCosts: '', targetMarginPct: 30, plannedVolume: '' };

export function PricingPage() {
  usePageTitle('Pricing');
  const scenarios = useScenarios();
  const workspace = useWorkspace();
  const createScenario = useCreateScenario();
  const updateScenario = useUpdateScenario();
  const deleteScenario = useDeleteScenario();

  const [state, setState] = useState<CalculatorState>(EMPTY_STATE);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [scenarioName, setScenarioName] = useState('');
  const [deleting, setDeleting] = useState<PricingScenario | null>(null);
  const [saving, setSaving] = useState(false);

  const { currency, symbol } = useMoney();

  const patch = (p: Partial<CalculatorState>) => setState((s) => ({ ...s, ...p }));

  // Keep raw numbers as numbers for the calculator
  const costMinor = state.unitVariableCost === '' ? null : state.unitVariableCost;
  const fixedMinor = state.fixedCosts === '' ? null : state.fixedCosts;
  const marginPct = state.targetMarginPct === '' ? null : Number(state.targetMarginPct);
  const volume = state.plannedVolume === '' || Number(state.plannedVolume) === 0 ? null : Number(state.plannedVolume);

  const result = useMemo(
    () =>
      computePricing({
        unitVariableCost: costMinor ?? -1, // -1 triggers the cost validation error
        fixedCosts: fixedMinor ?? -1,
        targetMarginPct: marginPct ?? 999,
        plannedVolume: volume,
      }),
    [costMinor, fixedMinor, marginPct, volume],
  );

  // Friendly "fill me in" errors instead of firing on first render
  const touched = costMinor !== null || fixedMinor !== null;
  const comparison = useMemo(
    () =>
      costMinor !== null && fixedMinor !== null
        ? marginComparisonPoints({ unitVariableCost: costMinor, fixedCosts: fixedMinor, plannedVolume: volume })
        : [],
    [costMinor, fixedMinor, volume],
  );

  const explanation = useMemo(() => {
    if (result.breakEvenUnits === null || result.suggestedPrice === null) return null;
    return explainBreakEven({
      breakEvenUnits: result.breakEvenUnits,
      suggestedPrice: result.suggestedPrice,
      fixedCostsFormatted: formatCurrency(fixedMinor ?? 0, currency),
      priceFormatted: formatCurrency(result.suggestedPrice, currency),
      unitLabel: state.productName ? 'units' : 'units',
    });
  }, [result, fixedMinor, currency, state.productName]);

  const loadScenario = (s: PricingScenario) => {
    setEditingId(s.id);
    setScenarioName(s.name);
    setState({
      productName: s.productName,
      unitVariableCost: s.unitVariableCost,
      fixedCosts: s.fixedCosts,
      targetMarginPct: s.targetMarginPct,
      plannedVolume: s.plannedVolume ?? '',
    });
    toast.info(`Scenario “${s.name}” loaded into the calculator.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetCalculator = () => {
    setEditingId(null);
    setScenarioName('');
    setState(EMPTY_STATE);
  };

  const saveScenario = async () => {
    if (!scenarioName.trim()) {
      toast.error('Give the scenario a name first.');
      return;
    }
    if (!touched || result.errors.margin || result.errors.cost || result.errors.fixedCosts) {
      toast.error('Fix the calculator inputs before saving.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: scenarioName.trim(),
        productName: state.productName.trim() || 'Product / service',
        unitVariableCost: costMinor ?? 0,
        fixedCosts: fixedMinor ?? 0,
        targetMarginPct: marginPct ?? 0,
        plannedVolume: volume,
      };
      if (editingId) {
        await withToast(() => updateScenario.mutateAsync({ id: editingId, patch: payload }), 'Scenario updated.');
      } else {
        const created = await withToast(() => createScenario.mutateAsync(payload), 'Scenario saved.');
        setEditingId(created.id);
      }
    } catch {
      // toast shown
    } finally {
      setSaving(false);
    }
  };

  const duplicateScenario = async (s: PricingScenario) => {
    try {
      await withToast(
        () =>
          createScenario.mutateAsync({
            name: `${s.name} (copy)`,
            productName: s.productName,
            unitVariableCost: s.unitVariableCost,
            fixedCosts: s.fixedCosts,
            targetMarginPct: s.targetMarginPct,
            plannedVolume: s.plannedVolume,
          }),
        'Scenario duplicated.',
      );
    } catch {
      // toast shown
    }
  };

  return (
    <>
      <PageHeader
        title="Pricing"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        {/* Calculator */}
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><Calculator className="h-4 w-4 text-brand-500" aria-hidden /> Break-even & price calculator</span>}
            subtitle="Change any input and results update instantly"
            actions={
              <Button size="sm" variant="ghost" onClick={resetCalculator}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reset
              </Button>
            }
          />
          <CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Product / service name" htmlFor="pr-name">
                <Input id="pr-name" placeholder="e.g. Jute Table Runner (online)" value={state.productName} onChange={(e) => patch({ productName: e.target.value })} />
              </Field>
              <Field label="Target profit margin (%)" htmlFor="pr-margin" required error={result.errors.margin && touched ? result.errors.margin : undefined}>
                <Input
                  id="pr-margin"
                  type="number"
                  min="0"
                  max="99.99"
                  step="0.5"
                  value={state.targetMarginPct === '' ? '' : state.targetMarginPct}
                  onChange={(e) => patch({ targetMarginPct: e.target.value === '' ? '' : Number(e.target.value) })}
                />
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-2xs font-semibold text-ink-faint">Quick set:</span>
                  {[20, 30, 40, 50].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => patch({ targetMarginPct: m })}
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 text-2xs font-bold transition-colors',
                        marginPct === m
                          ? 'border-brand-300 bg-brand-50 text-brand-700'
                          : 'border-line bg-surface text-ink-soft hover:border-brand-200 hover:text-brand-600',
                      )}
                    >
                      {m}%
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={`Unit variable cost (${symbol})`} required error={result.errors.cost && touched ? result.errors.cost : undefined}>
                <MoneyInput currency={currency} value={state.unitVariableCost === '' ? '' : fromMinor(state.unitVariableCost)} onChange={(v) => patch({ unitVariableCost: v === '' ? '' : toMinor(v) })} ariaLabel="Unit variable cost" />
              </Field>
              <Field label={`Fixed costs for the period (${symbol})`} required error={result.errors.fixedCosts && touched ? result.errors.fixedCosts : undefined}>
                <MoneyInput currency={currency} value={state.fixedCosts === '' ? '' : fromMinor(state.fixedCosts)} onChange={(v) => patch({ fixedCosts: v === '' ? '' : toMinor(v) })} ariaLabel="Fixed costs" />
              </Field>
              <Field label="Planned sales volume (optional)" htmlFor="pr-volume" error={result.errors.plannedVolume}>
                <Input
                  id="pr-volume"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="e.g. 200"
                  value={state.plannedVolume === '' ? '' : state.plannedVolume}
                  onChange={(e) => patch({ plannedVolume: e.target.value === '' ? '' : Number(e.target.value) })}
                />
              </Field>
            </div>

            {/* Results */}
            {result.suggestedPrice !== null ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <ResultTile label="Suggested price" value={formatCurrency(result.suggestedPrice, currency)} highlight />
                  <ResultTile label="Contribution / unit" value={formatCurrency(result.contributionPerUnit ?? 0, currency)} tone={(result.contributionPerUnit ?? 0) > 0 ? 'green' : 'red'} />
                  <ResultTile
                    label="Break-even units"
                    value={result.breakEvenUnits !== null ? `${result.breakEvenUnits}` : '—'}
                   
                  />
                  <ResultTile label="Break-even revenue" value={result.breakEvenRevenue !== null ? formatCurrency(result.breakEvenRevenue, currency) : '—'} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <CopyReplyButton
                    text={buildQuoteText({
                      businessName: workspace.data?.name ?? '',
                      productName: state.productName,
                      unitPriceMinor: result.suggestedPrice,
                      currencyCode: currency,
                      volumeUnits: volume,
                      validDays: 15,
                      issueDateISO: todayISO(),
                    })}
                    label="Copy quote for customer"
                    toastMessage="Quote copied — paste it into Messenger, SMS or email. Costs, margin and break-even stay internal."
                  />
                  <span className="text-2xs text-ink-faint">
                    Only the price goes to the customer — your costs and margins stay in Floww. Valid 15 days.
                  </span>
                </div>

                {volume !== null && result.profitAtPlannedVolume !== null && (
                  <div
                    className={cn(
                      'rounded-xl border px-4 py-3 text-sm font-semibold',
                      result.profitAtPlannedVolume >= 0
                        ? 'border-brand-100 bg-brand-50 text-brand-700'
                        : 'border-danger-100 bg-danger-50 text-danger-600',
                    )}
                  >
                    At {volume} units: {result.profitAtPlannedVolume >= 0 ? 'profit' : 'loss'} of{' '}
                    <span className="font-extrabold">{formatCurrency(Math.abs(result.profitAtPlannedVolume), currency)}</span>
                    {' '}(contribution {formatCurrency(result.contributionPerUnit ?? 0, currency)} × {volume} − fixed {formatCurrency(fixedMinor ?? 0, currency)}).
                  </div>
                )}

                {explanation && (
                  <p className="rounded-xl border border-line bg-canvas/60 px-4 py-3 text-sm text-ink-soft">
                    <Info className="mr-1.5 inline h-4 w-4 text-brand-500" aria-hidden />
                    {explanation}
                  </p>
                )}

                {result.errors.contribution && (
                  <p className="rounded-xl border border-danger-100 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-600" role="alert">
                    {result.errors.contribution}
                  </p>
                )}

                {comparison.length > 0 && (
                  <div className="rounded-xl border border-line p-4">
                    <p className="mb-2 text-sm font-bold text-ink">Margin comparison</p>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {comparison.map((c) => {
                        const maxPrice = Math.max(...comparison.map((x) => x.price ?? 0), 1);
                        const isCurrent = marginPct === c.marginPct;
                        return (
                          <div
                            key={c.marginPct}
                            className={cn(
                              'rounded-lg border px-3 py-2.5 transition-colors',
                              isCurrent ? 'border-brand-300 bg-brand-50/60' : 'border-line bg-canvas/50',
                            )}
                          >
                            <p className={cn('text-xs font-bold uppercase tracking-wide', isCurrent ? 'text-brand-700' : 'text-ink-faint')}>
                              {c.marginPct}% margin{isCurrent ? ' · yours' : ''}
                            </p>
                            <p className="mt-1 text-sm font-extrabold text-ink">{c.price !== null ? formatCurrency(c.price, currency) : '—'}</p>
                            <p className="text-xs text-ink-soft">{c.breakEvenUnits !== null ? `break-even: ${c.breakEvenUnits} units` : 'price below cost'}</p>
                            {c.price !== null && (
                              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-canvas ring-1 ring-inset ring-line/60">
                                <span
                                  className={cn('block h-full rounded-full transition-all', isCurrent ? 'bg-brand-500' : 'bg-brand-300')}
                                  style={{ width: `${Math.max(6, Math.round((c.price / maxPrice) * 100))}%` }}
                                />
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-2xs text-ink-faint">Higher margins price higher but need fewer sales to break even — pick the one your market can pay.</p>
                  </div>
                )}

                <p className="text-2xs leading-5 text-ink-faint">
                  This calculator is a planning aid, not professional accounting advice. It works only with the costs you enter — remember to include taxes, platform/payment fees, delivery, returns and other costs in your variable or fixed inputs as appropriate.
                </p>
              </div>
            ) : (
              touched && result.errors.margin && (
                <p className="rounded-xl border border-danger-100 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-600" role="alert">
                  {result.errors.margin}
                </p>
              )
            )}

            {/* Save row */}
            <div className="rounded-xl border border-line bg-canvas/50 p-4">
              <p className="mb-3 text-sm font-bold text-ink">{editingId ? 'Update saved scenario' : 'Save this scenario'}</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  placeholder="Scenario name, e.g. “Runner — festival price”"
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  aria-label="Scenario name"
                  className="flex-1"
                />
                <Button onClick={saveScenario} loading={saving} disabled={!touched}>
                  <Save className="h-4 w-4" aria-hidden /> {editingId ? 'Update scenario' : 'Save scenario'}
                </Button>
                {editingId && (
                  <Button variant="outline" onClick={() => { setEditingId(null); }}>
                    Save as new
                  </Button>
                )}
              </div>
            </div>
          </CardBody>
        </Card>

        {/* Saved scenarios */}
        <Card className="h-fit lg:sticky lg:top-20">
          <CardHeader title="Saved scenarios" subtitle={`${scenarios.data?.length ?? 0} saved`} />
          <CardBody>
            {scenarios.isError ? (
              <QueryErrorState onRetry={() => void scenarios.refetch()} />
            ) : scenarios.isLoading ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-2 rounded-xl border border-line p-3.5">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                ))}
              </div>
            ) : (scenarios.data ?? []).length === 0 ? (
              <EmptyState
                compact
                icon={<Calculator className="h-5 w-5" aria-hidden />}
                title="No saved scenarios"
              />
            ) : (
              <ul className="space-y-3">
                {(scenarios.data ?? []).map((s) => (
                  <li key={s.id} className="rounded-xl border border-line p-3.5 transition-colors hover:border-brand-200">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink">{s.name}</p>
                        <p className="truncate text-xs text-ink-soft">{s.productName}</p>
                      </div>
                      <Chip tone="green">{s.targetMarginPct}% margin</Chip>
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      <div className="flex justify-between"><dt className="text-ink-faint">Cost/unit</dt><dd className="font-semibold">{formatCurrency(s.unitVariableCost, currency)}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-faint">Fixed</dt><dd className="font-semibold">{formatCurrency(s.fixedCosts, currency)}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-faint">Price</dt><dd className="font-semibold">{formatCurrency(computePricing({ unitVariableCost: s.unitVariableCost, fixedCosts: s.fixedCosts, targetMarginPct: s.targetMarginPct, plannedVolume: null }).suggestedPrice ?? 0, currency)}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-faint">Break-even</dt><dd className="font-semibold">{computePricing({ unitVariableCost: s.unitVariableCost, fixedCosts: s.fixedCosts, targetMarginPct: s.targetMarginPct, plannedVolume: null }).breakEvenUnits ?? '—'} units</dd></div>
                    </dl>
                    <div className="mt-2.5 flex items-center justify-between">
                      <span className="text-2xs text-ink-faint">Saved {formatDate(localDateOfTimestamp(s.updatedAt))}</span>
                      <span className="inline-flex items-center gap-1">
                        <Button size="sm" variant="secondary" onClick={() => loadScenario(s)}>
                          <Pencil className="h-3.5 w-3.5" aria-hidden /> Open
                        </Button>
                        <Button size="sm" variant="ghost" aria-label={`Duplicate ${s.name}`} onClick={() => void duplicateScenario(s)}>
                          <Copy className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                        <Button size="sm" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => setDeleting(s)}>
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete scenario?"
        message={`“${deleting?.name ?? ''}” will be permanently deleted.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (deleting) {
            await deleteScenario.mutateAsync(deleting.id);
            if (editingId === deleting.id) resetCalculator();
          }
        }}
      />
    </>
  );
}

function ResultTile({ label, value, hint, tone = 'neutral', highlight }: { label: string; value: string; hint?: string; tone?: 'neutral' | 'green' | 'red'; highlight?: boolean }) {
  return (
    <div className={cn('rounded-xl border p-3.5', highlight ? 'border-brand-200 bg-brand-50/70' : 'border-line bg-surface')}>
      <p className="text-2xs font-bold uppercase tracking-wide text-ink-faint">{label}</p>
      <p className={cn(
        'mt-1 text-lg font-extrabold tabular-nums',
        tone === 'green' && 'text-brand-600',
        tone === 'red' && 'text-danger-600',
        (!tone || tone === 'neutral') && 'text-ink',
      )}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-2xs text-ink-faint">{hint}</p>}
    </div>
  );
}
