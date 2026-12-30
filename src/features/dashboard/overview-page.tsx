import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { toast } from 'sonner';
import {
  Banknote,
  AlertTriangle,
  BellOff,
  Check,
  Package,
  Users,
  MessageSquareHeart,
  ArrowRight,
  CalendarDays,
  Activity as ActivityIcon,
  Inbox,
  Percent,
  Plus,
  ReceiptText,
  UserRound,
  Settings as SettingsIcon,
  Clock3,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { computeInvoiceTotals, totalPaid, amountDue, derivedStatusOf, DERIVED_STATUS_LABELS } from '@/lib/calculations/invoice';
import { stockStatus } from '@/lib/calculations/stock';
import { followUpDateStatus, leadNeedsFollowUp } from '@/lib/calculations/leads';
import { attentionKey, type AttentionItem } from '@/lib/calculations/attention';
import { lastNMonthKeys, todayISO, formatDate, formatMonthLabel, localDateOfTimestamp } from '@/lib/date';
import { formatCurrency, formatCurrencyCompact, currencySymbol } from '@/lib/formatters/currency';
import { useActivity, useComplaints, useInvoices, useLeads, useProducts, useWorkspace } from '@/hooks/useData';
import { useAttention } from '@/hooks/useAttention';
import { Card, CardBody, CardHeader, PageHeader, StatCard, EmptyState, Skeleton, Chip, QueryErrorState } from '@/components/ui/primitives';
import { ATTENTION_ICONS, TIME_TONE_CLASSES, attentionIconTone } from '@/components/ui/attention-visuals';
import { InvoiceStatusChip } from '@/components/ui/status-chips';
import { cn } from '@/lib/utils';
import type { ActivityEntityType, CurrencyCode } from '@/types';

/**
 * Overview — answers "what needs my attention today?" from live records only.
 * Every number on this page is derived from the same pure functions the modules use,
 * so the dashboard can never contradict the records.
 */

/** "Good morning" style greeting from the local clock. Pure presentation. */
function greetingForNow(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Whole-taka formatting for the five summary cards — exact, never truncated. */
function formatStatValue(minor: number, currency: CurrencyCode): string {
  const major = minor / 100;
  if (Math.abs(major) >= 1000) {
    const formatted = new Intl.NumberFormat('en-BD', { maximumFractionDigits: 0 }).format(Math.abs(Math.round(major)));
    return `${major < 0 ? '-' : ''}${currencySymbol(currency)}${formatted}`;
  }
  return formatCurrency(minor, currency);
}

const QUICK_ACTIONS = [
  { label: 'New invoice', hint: 'Bill a customer', to: '/cash-flow', icon: ReceiptText },
  { label: 'Restock', hint: 'Update stock levels', to: '/inventory', icon: Package },
  { label: 'New lead', hint: 'Add a prospect', to: '/sales', icon: Users },
  { label: 'Reply inbox', hint: 'Handle complaints', to: '/customers', icon: MessageSquareHeart },
] as const;

const ACTIVITY_ICONS: Record<ActivityEntityType, typeof ReceiptText> = {
  invoice: ReceiptText,
  payment: Banknote,
  product: Package,
  stock: Package,
  pricing: Percent,
  lead: Users,
  interaction: Users,
  complaint: MessageSquareHeart,
  customer: UserRound,
  workspace: SettingsIcon,
};

function activityIconTone(entityType: ActivityEntityType): string {
  switch (entityType) {
    case 'invoice':
    case 'payment':
      return 'bg-brand-50 text-brand-600';
    case 'product':
    case 'stock':
      return 'bg-amber-50 text-amber-600';
    case 'pricing':
      return 'bg-info-50 text-info-500';
    case 'lead':
    case 'interaction':
      return 'bg-info-50 text-info-500';
    case 'complaint':
      return 'bg-violet-50 text-violet-600';
    default:
      return 'bg-canvas text-ink-soft';
  }
}

export function OverviewPage() {
  usePageTitle('Overview');
  const navigate = useNavigate();
  const workspace = useWorkspace();
  const invoices = useInvoices();
  const products = useProducts();
  const leads = useLeads();
  const complaints = useComplaints();
  const activity = useActivity(8);
  const today = todayISO();

  const currency = workspace.data?.currency ?? 'BDT';
  const loading = invoices.isLoading || products.isLoading || leads.isLoading || complaints.isLoading;
  const loadError = invoices.isError || products.isError || leads.isError || complaints.isError ? invoices.error ?? products.error ?? leads.error ?? complaints.error : null;

  const derived = useMemo(() => {
    const rows = (invoices.data ?? []).map((inv) => {
      const totals = computeInvoiceTotals(inv);
      const paid = totalPaid(inv.payments);
      const status = derivedStatusOf(inv, inv.payments, today);
      return { inv, totals, paid, due: amountDue(totals.total, paid), status };
    });

    let outstanding = 0;
    let overdueAmount = 0;
    let overdueCount = 0;
    for (const r of rows) {
      if (r.status !== 'draft' && r.due > 0) outstanding += r.due;
      if (r.status === 'overdue') {
        overdueAmount += r.due;
        overdueCount += 1;
      }
    }

    const productsList = products.data ?? [];
    const lowStock = productsList.filter((p) => stockStatus(p.currentStock, p.reorderLevel) === 'low_stock');
    const outStock = productsList.filter((p) => stockStatus(p.currentStock, p.reorderLevel) === 'out_of_stock');

    const openComplaints = (complaints.data ?? []).filter((c) => c.status !== 'resolved');
    const urgentComplaints = openComplaints.filter((c) => c.priority === 'urgent' || c.priority === 'high');

    return { rows, outstanding, overdueAmount, overdueCount, lowStock, outStock, openComplaints, urgentComplaints };
  }, [invoices.data, products.data, complaints.data, today]);

  // Same derived list the notification bell uses — dashboard and bell can never disagree.
  const {
    items: attention,
    hidden: snoozedAttention,
    snoozeItem,
    markDone,
    restore,
    restoreDone,
    restoreAll,
    loading: attentionLoading,
  } = useAttention();

  const snoozeAttentionItem = (item: AttentionItem) => {
    const key = attentionKey(item);
    snoozeItem(item);
    toast.success('Snoozed until tomorrow', {
      action: { label: 'Undo', onClick: () => restore([key]) },
    });
  };

  const doneAttentionItem = (item: AttentionItem) => {
    const key = attentionKey(item);
    markDone([item]);
    toast.success('Marked as done', {
      action: { label: 'Undo', onClick: () => restoreDone([key]) },
    });
  };

  // Receivables/collections trend from dated records only (last 6 months)
  const collections = useMemo(() => {
    const months = lastNMonthKeys(6, today);
    return months.map((m) => {
      const invoiced = derived.rows
        .filter((r) => r.inv.issueDate.startsWith(m.key) && r.status !== 'draft')
        .reduce((acc, r) => acc + r.totals.total, 0);
      const collected = (invoices.data ?? []).reduce((acc, inv) => {
        return (
          acc +
          inv.payments
            .filter((p) => p.paidAt.startsWith(m.key))
            .reduce((a, p) => a + p.amount, 0)
        );
      }, 0);
      return {
        key: m.key,
        month: formatMonthLabel(m.year, m.monthIndex),
        invoiced: Math.round(invoiced / 100),
        collected: Math.round(collected / 100),
        hasData: invoiced > 0 || collected > 0,
      };
    });
  }, [derived.rows, invoices.data, today]);

  const anyCollectionData = collections.some((c) => c.hasData);

  // This month's collection rate — derived from the same dated records as the chart.
  const thisMonth = collections[collections.length - 1];
  const monthInvoicedMinor = thisMonth.invoiced * 100;
  const monthCollectedMinor = thisMonth.collected * 100;
  const collectionRate = monthInvoicedMinor > 0 ? Math.round((monthCollectedMinor / monthInvoicedMinor) * 100) : null;

  // Collected amount vs the previous month — honest month-over-month signal.
  const collectedDelta = useMemo(() => {
    const prev = collections[collections.length - 2];
    if (!prev || prev.collected <= 0) return null;
    return Math.round(((thisMonth.collected - prev.collected) / prev.collected) * 100);
  }, [collections, thisMonth]);

  // Follow-up split for the leads card hint
  const followUpSplit = useMemo(() => {
    let dueToday = 0;
    let overdue = 0;
    // Counted from the leads themselves (like the Sales page and sidebar), not from the
    // snooze-filtered notification list — snoozing an alert must not make the lead vanish.
    for (const lead of leads.data ?? []) {
      if (!leadNeedsFollowUp(lead, today)) continue;
      if (followUpDateStatus(lead.nextFollowUpDate, today) === 'overdue') overdue += 1;
      else dueToday += 1;
    }
    return { dueToday, overdue };
  }, [leads.data, today]);

  const statusBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of derived.rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
    return Object.entries(DERIVED_STATUS_LABELS)
      .filter(([key]) => counts[key])
      .map(([key, label]) => ({ status: key, label, count: counts[key] }));
  }, [derived.rows]);

  const STATUS_COLORS: Record<string, string> = {
    draft: '#98A199',
    unpaid: '#31629B',
    partial: '#B97D0C',
    overdue: '#C03A3A',
    paid: '#218653',
  };

  const inventoryHealth = useMemo(() => {
    const productsList = products.data ?? [];
    const healthy = productsList.length - derived.lowStock.length - derived.outStock.length;
    return [
      { name: 'Healthy', count: healthy, color: '#218653' },
      { name: 'Low stock', count: derived.lowStock.length, color: '#B97D0C' },
      { name: 'Out of stock', count: derived.outStock.length, color: '#C03A3A' },
    ].filter((d) => d.count > 0);
  }, [products.data, derived.lowStock.length, derived.outStock.length]);

  return (
    <>
      <PageHeader
        title={`${greetingForNow()}${workspace.data?.name ? `, ${workspace.data.name}` : ''}`}
        actions={
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink-soft shadow-soft">
            <CalendarDays className="h-3.5 w-3.5 text-brand-500" aria-hidden />
            {formatDate(today)}
          </span>
        }
      />

      {loadError && (
        <div className="mt-4">
          <QueryErrorState error={loadError} onRetry={() => void Promise.all([invoices.refetch(), products.refetch(), leads.refetch(), complaints.refetch()])} />
        </div>
      )}

      {/* Quick actions — the four most common starts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {QUICK_ACTIONS.map(({ label, hint, to, icon: Icon }) => (
          <button
            key={to}
            type="button"
            onClick={() => navigate(to)}
            className="group flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left shadow-soft transition-all hover:border-brand-200 hover:shadow-raised"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 transition-colors group-hover:bg-brand-100" aria-hidden>
              <Icon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-ink">{label}</span>
              <span className="hidden truncate text-2xs text-ink-faint sm:block">{hint}</span>
            </span>
            <Plus className="h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform group-hover:rotate-90 group-hover:text-brand-500" aria-hidden />
          </button>
        ))}
      </div>

      {/* Summary cards — each navigates to the filtered module */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <StatCard
          label="Outstanding"
          value={formatStatValue(derived.outstanding, currency)}
          hint="Money to collect"
          tone="blue"
          icon={<Banknote className="h-5 w-5" aria-hidden />}
          loading={loading}
          onClick={() => navigate('/cash-flow')}
        />
        <StatCard
          label="Overdue"
          value={formatStatValue(derived.overdueAmount, currency)}
          hint={`${derived.overdueCount} overdue invoice${derived.overdueCount === 1 ? '' : 's'}`}
          tone={derived.overdueCount > 0 ? 'red' : 'green'}
          icon={<AlertTriangle className="h-5 w-5" aria-hidden />}
          loading={loading}
          onClick={() => navigate('/cash-flow')}
        />
        <StatCard
          label="Stock to reorder"
          value={String(derived.lowStock.length + derived.outStock.length)}
          hint={`${derived.lowStock.length} low · ${derived.outStock.length} out`}
          tone={derived.lowStock.length + derived.outStock.length > 0 ? 'amber' : 'green'}
          icon={<Package className="h-5 w-5" aria-hidden />}
          loading={loading}
          onClick={() => navigate('/inventory')}
        />
        <StatCard
          label="Leads to contact"
          value={String(followUpSplit.dueToday + followUpSplit.overdue)}
          hint={`${followUpSplit.overdue} overdue · ${followUpSplit.dueToday} due today`}
          tone={followUpSplit.overdue > 0 ? 'red' : 'blue'}
          icon={<Users className="h-5 w-5" aria-hidden />}
          loading={loading}
          onClick={() => navigate('/sales')}
        />
        <StatCard
          label="Open complaints"
          value={String(derived.openComplaints.length)}
          hint={`${derived.urgentComplaints.length} high or urgent`}
          tone={derived.urgentComplaints.length > 0 ? 'red' : 'neutral'}
          icon={<MessageSquareHeart className="h-5 w-5" aria-hidden />}
          loading={loading}
          onClick={() => navigate('/customers')}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* Attention required */}
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden /> Attention required</span>}
            actions={
              attention.length > 0 ? (
                <Chip tone={attention.length > 6 ? 'red' : 'amber'} dot>
                  {attention.length} item{attention.length === 1 ? '' : 's'}
                </Chip>
              ) : (
                <Chip tone="green" dot>All clear</Chip>
              )
            }
          />
          <CardBody className="space-y-2">
            {attentionLoading ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
              </div>
            ) : attention.length === 0 ? (
              <EmptyState
                compact
                icon={<Inbox className="h-5 w-5" aria-hidden />}
                title="Nothing needs attention right now"
              />
            ) : (
              attention.slice(0, 10).map((item) => {
                const RowIcon = ATTENTION_ICONS[item.kind];
                return (
                  <div
                    key={attentionKey(item)}
                    className="group/row flex animate-item-in items-stretch rounded-xl border border-line bg-surface transition-all hover:border-brand-200 hover:shadow-soft"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`${item.route}?${item.searchParam}`)}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3.5 py-2.5 text-left"
                    >
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                          attentionIconTone(item.kind),
                        )}
                        aria-hidden
                      >
                        <RowIcon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-ink">{item.title}</span>
                          <span
                            className={cn(
                              'hidden shrink-0 rounded-full border px-2 py-0.5 text-2xs font-bold sm:inline-flex',
                              TIME_TONE_CLASSES[item.timeTone],
                            )}
                          >
                            {item.timeLabel}
                          </span>
                        </span>
                        <span className="block truncate text-xs text-ink-soft">{item.detail}</span>
                      </span>
                      <span className="hidden shrink-0 items-center gap-1 text-xs font-bold text-brand-600 group-hover/row:inline-flex sm:inline-flex">
                        {item.actionLabel}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => doneAttentionItem(item)}
                      className="my-auto mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-faint opacity-0 transition-all hover:bg-brand-50 hover:text-brand-600 focus-visible:opacity-100 group-hover/row:opacity-100"
                      title="Mark as done — hidden until its record changes"
                      aria-label={`Mark "${item.title}" as done`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => snoozeAttentionItem(item)}
                      className="my-auto mr-2.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-faint opacity-0 transition-all hover:bg-canvas hover:text-ink focus-visible:opacity-100 group-hover/row:opacity-100"
                      title="Snooze until tomorrow"
                      aria-label={`Snooze "${item.title}" until tomorrow`}
                    >
                      <BellOff className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                );
              })
            )}
            {snoozedAttention.length > 0 && (
              <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
                <p className="inline-flex items-center gap-1.5 text-xs text-ink-faint">
                  <BellOff className="h-3.5 w-3.5" aria-hidden />
                  {snoozedAttention.length} snoozed
                </p>
                <button
                  type="button"
                  onClick={() => {
                    restoreAll();
                    toast('All notifications restored');
                  }}
                  className="text-xs font-bold text-brand-600 hover:text-brand-700"
                >
                  Restore all
                </button>
              </div>
            )}
            {attention.length > 10 && (
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                className="block w-full pt-1 text-center text-xs font-bold text-brand-600 hover:text-brand-700"
              >
                + {attention.length - 10} more items — open the notification center
              </button>
            )}
          </CardBody>
        </Card>

        {/* Recent activity */}
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><ActivityIcon className="h-4 w-4 text-brand-500" aria-hidden /> Recent activity</span>}
          />
          <CardBody>
            {activity.isLoading ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : (activity.data ?? []).length === 0 ? (
              <EmptyState
                compact
                icon={<ActivityIcon className="h-5 w-5" aria-hidden />}
                title="No activity yet"
              />
            ) : (
              <ol className="relative space-y-3 border-l-2 border-line pl-4 ml-1.5">
                {(activity.data ?? []).slice(0, 8).map((entry) => {
                  const Icon = ACTIVITY_ICONS[entry.entityType] ?? ActivityIcon;
                  return (
                    <li key={entry.id} className="relative">
                      <span
                        className={cn(
                          'absolute -left-[27px] mt-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface',
                          activityIconTone(entry.entityType),
                        )}
                        aria-hidden
                      >
                        <Icon className="h-3 w-3" />
                      </span>
                      <p className="text-sm leading-5 text-ink">{entry.summary}</p>
                      <p className="text-2xs text-ink-faint">
                        {entry.actor} · {formatDate(localDateOfTimestamp(entry.createdAt))}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Business overview */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Invoiced vs collected"
            actions={
              !loading && anyCollectionData && thisMonth ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Chip tone="gray" className="font-bold">
                    <Banknote className="h-3 w-3 text-ink-faint" aria-hidden />
                    Invoiced: {formatCurrency(monthInvoicedMinor, currency)}
                  </Chip>
                  <Chip tone="green" className="font-bold">
                    Collected: {formatCurrency(monthCollectedMinor, currency)}
                  </Chip>
                  <Chip tone={collectionRate !== null && collectionRate >= 80 ? 'green' : collectionRate !== null && collectionRate >= 50 ? 'amber' : 'red'} dot>
                    {collectionRate === null ? 'No bills yet' : `${collectionRate}% collected`}
                  </Chip>
                  {collectedDelta !== null && (
                    <Chip tone={collectedDelta >= 0 ? 'green' : 'red'} className="font-bold">
                      {collectedDelta >= 0 ? <TrendingUp className="h-3 w-3" aria-hidden /> : <TrendingDown className="h-3 w-3" aria-hidden />}
                      {collectedDelta >= 0 ? '+' : ''}{collectedDelta}% vs last month
                    </Chip>
                  )}
                </div>
              ) : null
            }
          />
          <CardBody>
            {loading ? (
              <Skeleton className="h-56 w-full" />
            ) : !anyCollectionData ? (
              <EmptyState
                compact
                icon={<Banknote className="h-5 w-5" aria-hidden />}
                title="Not enough dated records yet"
                description="Create invoices and record payments to see the trend."
              />
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={collections} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6EAE6" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#69736C' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#69736C' }}
                      axisLine={false}
                      tickLine={false}
                      width={54}
                      tickFormatter={(v: number) => formatCurrencyCompact(v * 100, currency)}
                    />
                    <Tooltip
                      formatter={(value: number | string, name: string) => [formatCurrency(Number(value) * 100, currency), name === 'invoiced' ? 'Invoiced' : 'Collected']}
                      contentStyle={{ borderRadius: 12, border: '1px solid #E6EAE6', fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} formatter={(value: string) => (value === 'invoiced' ? 'Invoiced' : 'Collected')} />
                    <Bar dataKey="invoiced" fill="#B4DEC4" radius={[6, 6, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="collected" fill="#218653" radius={[6, 6, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Invoice status" />
          <CardBody>
            {loading ? (
              <Skeleton className="h-56 w-full" />
            ) : statusBreakdown.length === 0 ? (
              <EmptyState compact title="No invoices yet" description="Create your first invoice in Cash Flow." />
            ) : (
              <div className="flex flex-col items-center gap-3">
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={statusBreakdown} dataKey="count" nameKey="label" innerRadius={38} outerRadius={62} paddingAngle={3}>
                        {statusBreakdown.map((entry) => (
                          <Cell key={entry.status} fill={STATUS_COLORS[entry.status]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: number | string, name: string) => [`${value} invoice${Number(value) === 1 ? '' : 's'}`, name]} contentStyle={{ borderRadius: 12, border: '1px solid #E6EAE6', fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {statusBreakdown.map((entry) => (
                    <span key={entry.status} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-2xs font-semibold text-ink-soft">
                      <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[entry.status] }} aria-hidden />
                      {entry.label} · {entry.count}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Inventory health"
            subtitle={`${products.data?.length ?? 0} products tracked`}
            actions={
              <button type="button" onClick={() => navigate('/inventory')} className="text-xs font-bold text-brand-600 hover:text-brand-700">
                Open inventory →
              </button>
            }
          />
          <CardBody>
            {loading ? (
              <Skeleton className="h-28 w-full" />
            ) : (products.data ?? []).length === 0 ? (
              <EmptyState compact title="No products yet" description="Add products to see stock health here." />
            ) : (
              <div className="space-y-3">
                {inventoryHealth.map((segment) => (
                  <div key={segment.name}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink-soft">{segment.name}</span>
                      <span className="font-bold text-ink">{segment.count}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-canvas">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.round((segment.count / Math.max(1, (products.data ?? []).length)) * 100)}%`,
                          background: segment.color,
                        }}
                        aria-hidden
                      />
                    </div>
                  </div>
                ))}
                {derived.lowStock.slice(0, 3).concat(derived.outStock.slice(0, 2)).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {derived.outStock.slice(0, 2).map((p) => (
                      <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full border border-danger-100 bg-danger-50 px-2.5 py-0.5 text-2xs font-bold text-danger-600">
                        {p.name}: out of stock
                      </span>
                    ))}
                    {derived.lowStock.slice(0, 3).map((p) => (
                      <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full border border-amber-100 bg-amber-50 px-2.5 py-0.5 text-2xs font-bold text-amber-700">
                        {p.name}: {p.currentStock} {p.unitLabel} left
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Latest invoices"
            actions={
              <button type="button" onClick={() => navigate('/cash-flow')} className="text-xs font-bold text-brand-600 hover:text-brand-700">
                Open cash flow →
              </button>
            }
          />
          <CardBody>
            {loading ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : derived.rows.length === 0 ? (
              <EmptyState compact title="No invoices yet" description="Create an invoice to start tracking receivables." />
            ) : (
              <ul className="divide-y divide-line">
                {derived.rows.slice(0, 5).map((r) => (
                  <li key={r.inv.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                    <button type="button" onClick={() => navigate(`/cash-flow?invoice=${r.inv.id}`)} className="text-sm font-bold text-ink hover:text-brand-600 hover:underline underline-offset-2">
                      {r.inv.number}
                    </button>
                    <span className="inline-flex items-center gap-1 text-xs text-ink-faint">
                      <Clock3 className="h-3 w-3" aria-hidden />
                      due {formatDate(r.inv.dueDate)}
                    </span>
                    <span className="ml-auto tabular-nums text-sm font-bold">
                      {r.due > 0 ? formatCurrency(r.due, currency) : formatCurrency(0, currency)}
                      <span className="ml-1 text-2xs font-semibold text-ink-faint">{r.due > 0 ? 'due' : 'clear'}</span>
                    </span>
                    <InvoiceStatusChip status={r.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
