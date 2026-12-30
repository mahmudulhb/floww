import { usePageTitle } from '@/hooks/usePageTitle';
import { useMoney } from '@/hooks/useMoney';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus, Banknote, AlertTriangle, Search, X, FileText, ArrowUpDown, ArrowUp, ArrowDown, Download, Clock3, Users, Wallet, TrendingUp, TrendingDown, UserRound } from 'lucide-react';
import type { DerivedInvoiceStatus, InvoiceInput, InvoiceWithRelations } from '@/types';
import { computeInvoiceTotals, totalPaid, amountDue, derivedStatusOf, DERIVED_STATUS_LABELS, invoiceTimingLabel, suggestInvoiceNumber } from '@/lib/calculations/invoice';
import { fromMinor } from '@/lib/calculations/money';
import { downloadCSV } from '@/lib/download';


import { formatDate, todayISO, addDaysISO, monthKeyStart, lastNMonthKeys, daysFromToday } from '@/lib/date';
import { useCreateInvoice, useCustomers, useDeleteInvoice, useInvoices, useMarkInvoiceSent, useWorkspace, withToast, useRemovePayment } from '@/hooks/useData';
import { PageHeader, Card, CardBody, CardHeader, StatCard, EmptyState, Skeleton, TableWrap, Chip, QueryErrorState } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/inputs';
import { InvoiceStatusChip } from '@/components/ui/status-chips';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { InvoiceFormDialog } from './invoice-form-dialog';
import { InvoiceDetailPanel } from './invoice-detail-panel';
import { PaymentDialog } from './payment-dialog';
import { matchesQuery, cn } from '@/lib/utils';

type SortKey = 'due' | 'amount' | 'number';

/** Cash Flow module: who owes money, which invoices are overdue, how much in total. */
export function CashFlowPage() {
  usePageTitle('Cash Flow');
  const invoices = useInvoices();  const { fmt } = useMoney();

  const customers = useCustomers();
  const workspace = useWorkspace();
  const markSent = useMarkInvoiceSent();
  const deleteInvoice = useDeleteInvoice();
  const removePayment = useRemovePayment();
  const createInvoice = useCreateInvoice();
  const [searchParams, setSearchParams] = useSearchParams();

  const today = todayISO();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<InvoiceWithRelations | null>(null);
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('invoice'));
  const [paymentFor, setPaymentFor] = useState<InvoiceWithRelations | null>(null);
  const [deleting, setDeleting] = useState<InvoiceWithRelations | null>(null);
  const [removingPayment, setRemovingPayment] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DerivedInvoiceStatus>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'overdue' | 'this_month' | 'next_30'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('due');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  // Deep links from Customer Care: ?customer=<id> filters the table to one customer,
  // ?newFor=<id> opens the invoice form with that customer preselected.
  const [customerFilter, setCustomerFilter] = useState<string | null>(null);
  const [newFor, setNewFor] = useState<string | null>(null);

  useEffect(() => {
    const fromUrl = searchParams.get('invoice');
    const customerParam = searchParams.get('customer');
    const newForParam = searchParams.get('newFor');
    if (customerParam) setCustomerFilter(customerParam);
    if (newForParam) {
      setEditing(null);
      setNewFor(newForParam);
      setFormOpen(true);
    }
    if (fromUrl) setDetailId(fromUrl);
    if (searchParams.toString() !== '') setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const withDerived = useMemo(() => {
    return (invoices.data ?? []).map((inv) => {
      const totals = computeInvoiceTotals(inv);
      const paid = totalPaid(inv.payments);
      const status = derivedStatusOf(inv, inv.payments, today);
      return { inv, totals, paid, due: amountDue(totals.total, paid), status };
    });
  }, [invoices.data, today]);

  const summary = useMemo(() => {
    let outstanding = 0;
    let overdueAmount = 0;
    let overdueCount = 0;
    const monthStart = monthKeyStart(lastNMonthKeys(1, today)[0].key);
    let paidThisMonth = 0;
    for (const row of withDerived) {
      if (row.status !== 'draft' && row.due > 0) outstanding += row.due;
      if (row.status === 'overdue') {
        overdueAmount += row.due;
        overdueCount += 1;
      }
      for (const p of row.inv.payments) {
        // "Paid this month" is money actually received so far — a future-dated
        // entry must not inflate it.
        if (p.paidAt >= monthStart && p.paidAt <= today) paidThisMonth += p.amount;
      }
    }
    return { outstanding, overdueAmount, overdueCount, paidThisMonth };
  }, [withDerived, today]);

  const filtered = useMemo(() => {
    const q = query.trim();
    const filteredRows = withDerived.filter((row) => {
      const customerName = customers.data?.find((c) => c.id === row.inv.customerId)?.name ?? '';
      if (q && !(matchesQuery(row.inv.number, q) || matchesQuery(customerName, q))) return false;
      if (customerFilter && row.inv.customerId !== customerFilter) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (dateFilter === 'overdue' && row.status !== 'overdue') return false;
      if (dateFilter === 'this_month' && !row.inv.issueDate.startsWith(today.slice(0, 7))) return false;
      // A draft is not a bill yet — it never counts as "due within 30 days".
      if (dateFilter === 'next_30' && !(row.inv.dueDate >= today && row.inv.dueDate <= addDaysISO(today, 30) && row.status !== 'draft' && row.due > 0 && row.status !== 'paid')) return false;
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return filteredRows.sort((a, b) => {
      if (sortKey === 'due') return a.inv.dueDate < b.inv.dueDate ? -dir : a.inv.dueDate > b.inv.dueDate ? dir : 0;
      if (sortKey === 'amount') return (a.totals.total - b.totals.total) * dir;
      return a.inv.number < b.inv.number ? -dir : a.inv.number > b.inv.number ? dir : 0;
    });
  }, [withDerived, customers.data, query, statusFilter, dateFilter, sortKey, sortDir, today, customerFilter]);

  const customerFilterName = customerFilter ? (customers.data?.find((c) => c.id === customerFilter)?.name ?? 'Customer') : null;

  // Collections overview: status share, how long money has been overdue, and the
  // customers worth calling first. Derived from the same rows as the table above.
  const collections = useMemo(() => {
    const buckets = [
      { label: '1–7 days', min: 1, max: 7, amount: 0, count: 0 },
      { label: '8–30 days', min: 8, max: 30, amount: 0, count: 0 },
      { label: '31–90 days', min: 31, max: 90, amount: 0, count: 0 },
      { label: '90+ days', min: 91, max: Number.POSITIVE_INFINITY, amount: 0, count: 0 },
    ];
    const dueByCustomer = new Map<string, number>();
    for (const row of withDerived) {
      if (row.status !== 'overdue' || row.due <= 0) continue;
      const daysOverdue = -daysFromToday(row.inv.dueDate, today);
      const bucket = buckets.find((b) => daysOverdue >= b.min && daysOverdue <= b.max);
      if (bucket) {
        bucket.amount += row.due;
        bucket.count += 1;
      }
      dueByCustomer.set(row.inv.customerId, (dueByCustomer.get(row.inv.customerId) ?? 0) + row.due);
    }
    const topDebtors = [...dueByCustomer.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([customerId, due]) => ({
        name: customers.data?.find((c) => c.id === customerId)?.name ?? 'Unknown customer',
        due,
      }));
    return { buckets, topDebtors };
  }, [withDerived, customers.data, today]);

  const statusCounts = useMemo(
    () =>
      (Object.keys(DERIVED_STATUS_LABELS) as DerivedInvoiceStatus[]).map((status) => ({
        status,
        count: withDerived.filter((r) => r.status === status).length,
      })),
    [withDerived],
  );

  // Month-over-month collection delta, derived purely from payment dates.
  const collectionDelta = useMemo(() => {
    const months = lastNMonthKeys(2, today);
    const thisMonthKey = months[1].key;
    const prevMonthKey = months[0].key;
    let thisMonth = 0;
    let prevMonth = 0;
    for (const row of withDerived) {
      for (const p of row.inv.payments) {
        if (p.paidAt.startsWith(thisMonthKey)) thisMonth += p.amount;
        else if (p.paidAt.startsWith(prevMonthKey)) prevMonth += p.amount;
      }
    }
    if (prevMonth <= 0) return null;
    const pct = Math.round(((thisMonth - prevMonth) / prevMonth) * 100);
    return { thisMonth, prevMonth, pct };
  }, [withDerived, today]);

  const detailInvoice = withDerived.find((r) => r.inv.id === detailId)?.inv ?? null;
  const detailCustomer = customers.data?.find((c) => c.id === detailInvoice?.customerId);

  // Export what you see: the current filtered, sorted invoice list as CSV.
  const exportCSV = () => {
    const rows = filtered.map((row) => ({
      invoice: row.inv.number,
      customer: customers.data?.find((c) => c.id === row.inv.customerId)?.name ?? '',
      issue_date: row.inv.issueDate,
      due_date: row.inv.dueDate,
      status: row.status,
      total: fromMinor(row.totals.total),
      paid: fromMinor(row.paid),
      balance_due: fromMinor(row.due),
    }));
    downloadCSV(`floww-invoices-${today}.csv`, rows);
    toast.success(`${rows.length} invoices exported to CSV.`);
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  // Repeat billing: copy every line into a fresh draft — items, discount and tax
  // come along; dates and number are set fresh. Nothing is auto-sent.
  const duplicateInvoice = async (inv: InvoiceWithRelations) => {
    const input: InvoiceInput = {
      number: suggestInvoiceNumber(invoices.data ?? []),
      customerId: inv.customerId,
      issueDate: today,
      dueDate: addDaysISO(today, 14),
      baseStatus: 'draft',
      discountType: inv.discountType,
      discountValue: inv.discountValue,
      taxType: inv.taxType,
      taxValue: inv.taxValue,
      taxLabel: inv.taxLabel,
      notes: inv.notes ?? null,
      items: inv.items.map((item) => ({
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    };
    try {
      const created = await withToast(
        () => createInvoice.mutateAsync(input),
        `Invoice ${input.number} created as a draft — a copy of ${inv.number}.`,
      );
      setDetailId(created.id);
    } catch {
      // failure toast is shown by the data layer
    }
  };

  const activeFilters = query !== '' || statusFilter !== 'all' || dateFilter !== 'all' || customerFilter !== null;

  return (
    <>
      <PageHeader
        title="Cash Flow"
        actions={
          <span className="inline-flex items-center gap-2">
            <Button variant="outline" disabled={filtered.length === 0} onClick={exportCSV}>
              <Download className="h-4 w-4" aria-hidden /> Export CSV
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setNewFor(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden /> New invoice
            </Button>
          </span>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Outstanding"
          value={fmt(summary.outstanding)}
          hint={`${withDerived.filter((r) => r.status !== 'draft' && r.due > 0).length} unpaid invoices`}
          tone="blue"
          icon={<Banknote className="h-5 w-5" aria-hidden />}
          loading={invoices.isLoading}
          onClick={() => {
            setStatusFilter('all');
            setDateFilter('all');
          }}
        />
        <StatCard
          label="Overdue"
          value={fmt(summary.overdueAmount)}
          hint={`${summary.overdueCount} overdue invoice${summary.overdueCount === 1 ? '' : 's'}`}
          tone={summary.overdueCount > 0 ? 'red' : 'neutral'}
          icon={<AlertTriangle className="h-5 w-5" aria-hidden />}
          loading={invoices.isLoading}
          onClick={() => setDateFilter('overdue')}
        />
        <StatCard
          label="Paid this month"
          value={fmt(summary.paidThisMonth)}
          hint={
            collectionDelta === null ? (
              'Payments recorded this month'
            ) : (
              <span className={cn('inline-flex items-center gap-1 font-semibold', collectionDelta.pct >= 0 ? 'text-brand-600' : 'text-danger-600')}>
                {collectionDelta.pct >= 0 ? <TrendingUp className="h-3 w-3" aria-hidden /> : <TrendingDown className="h-3 w-3" aria-hidden />}
                {collectionDelta.pct >= 0 ? '+' : ''}{collectionDelta.pct}% vs last month
              </span>
            )
          }
          tone="green"
          icon={<Banknote className="h-5 w-5" aria-hidden />}
          loading={invoices.isLoading}
        />
        <StatCard
          label="Drafts"
          value={String(withDerived.filter((r) => r.status === 'draft').length)}
          hint="Finish and send when ready"
          tone="neutral"
          icon={<FileText className="h-5 w-5" aria-hidden />}
          loading={invoices.isLoading}
          onClick={() => setStatusFilter('draft')}
        />
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden />
            <Input
              aria-label="Search invoices"
              placeholder="Search invoice or customer…"
              className="pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Select aria-label="Filter by status" className="w-auto min-w-[150px]" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
            <option value="all">All statuses</option>
            {Object.entries(DERIVED_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
          <Select aria-label="Filter by date" className="w-auto min-w-[160px]" value={dateFilter} onChange={(e) => setDateFilter(e.target.value as typeof dateFilter)}>
            <option value="all">All dates</option>
            <option value="overdue">Overdue only</option>
            <option value="this_month">Issued this month</option>
            <option value="next_30">Due within 30 days</option>
          </Select>
          {customerFilter && (
            <Chip tone="blue" className="max-w-[220px]">
              <UserRound className="h-3 w-3 shrink-0" aria-hidden />
              <span className="truncate">{customerFilterName}</span>
              <button
                type="button"
                onClick={() => setCustomerFilter(null)}
                aria-label={`Clear customer filter for ${customerFilterName}`}
                className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-info-100"
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </Chip>
          )}
          {activeFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery('');
                setStatusFilter('all');
                setDateFilter('all');
                setCustomerFilter(null);
              }}
            >
              <X className="h-3.5 w-3.5" aria-hidden /> Clear
            </Button>
          )}
          <span className="ml-auto text-xs text-ink-faint">{filtered.length} of {withDerived.length}</span>
        </div>

          {invoices.isError ? (
            <CardBody>
              <QueryErrorState onRetry={() => void invoices.refetch()} />
            </CardBody>
          ) : invoices.isLoading ? (
          <CardBody className="space-y-3">
            {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
          </CardBody>
        ) : filtered.length === 0 ? (
          <CardBody>
            <EmptyState
              icon={<FileText className="h-6 w-6" aria-hidden />}
              title={activeFilters ? 'No invoices match these filters' : 'No invoices yet'}
              description={activeFilters ? 'Try clearing the search or filters.' : undefined}
              action={!activeFilters ? (
                <Button
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden /> Create invoice
                </Button>
              ) : undefined}
            />
          </CardBody>
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <th className="floww-th">
                  <button type="button" className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink" onClick={() => toggleSort('number')}>
                    Invoice <SortIcon active={sortKey === 'number'} dir={sortDir} />
                  </button>
                </th>
                <th className="floww-th">Customer</th>
                <th className="floww-th">
                  <button type="button" className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink" onClick={() => toggleSort('due')}>
                    Due date <SortIcon active={sortKey === 'due'} dir={sortDir} />
                  </button>
                </th>
                <th className="floww-th">
                  <button type="button" className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink" onClick={() => toggleSort('amount')}>
                    Total <SortIcon active={sortKey === 'amount'} dir={sortDir} />
                  </button>
                </th>
                <th className="floww-th text-right">Paid</th>
                <th className="floww-th text-right">Due</th>
                <th className="floww-th">Status</th>
                <th className="floww-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const customerName = customers.data?.find((c) => c.id === row.inv.customerId)?.name ?? '—';
                return (
                  <tr key={row.inv.id} className="floww-table-row">
                    <td className="floww-td">
                      <button type="button" onClick={() => setDetailId(row.inv.id)} className="font-bold text-ink hover:text-brand-600 hover:underline underline-offset-2">
                        {row.inv.number}
                      </button>
                      {row.inv.baseStatus === 'draft' && <span className="ml-2 text-2xs font-semibold text-ink-faint">draft</span>}
                    </td>
                    <td className="floww-td">{customerName}</td>
                    <td className="floww-td whitespace-nowrap">
                      {formatDate(row.inv.dueDate)}
                      {row.status === 'overdue' && <span className="ml-1.5 text-2xs font-bold text-danger-600">overdue</span>}
                      {row.status !== 'draft' && row.due > 0 && row.status !== 'overdue' && (() => {
                        const timing = invoiceTimingLabel(row.inv.dueDate, today);
                        return (
                          <Chip
                            tone={timing.tone === 'danger' ? 'red' : timing.tone === 'amber' ? 'amber' : 'gray'}
                            className="ml-1.5"
                          >
                            {timing.label}
                          </Chip>
                        );
                      })()}
                    </td>
                    <td className="floww-td font-semibold tabular-nums">{fmt(row.totals.total)}</td>
                    <td className="floww-td text-right tabular-nums text-brand-600">{fmt(row.paid)}</td>
                    <td className="floww-td text-right font-bold tabular-nums">
                      {row.due > 0 ? fmt(row.due) : '—'}
                      {row.due > 0 && row.totals.total > 0 && row.status !== 'draft' && (() => {
                        const pct = Math.min(100, Math.round((row.paid / row.totals.total) * 100));
                        return (
                          <span
                            className="mt-1 block h-1 w-full min-w-[72px] overflow-hidden rounded-full bg-canvas ring-1 ring-inset ring-line/60"
                            role="img"
                            aria-label={`${pct}% of this invoice has been paid`}
                            title={`${pct}% paid`}
                          >
                            <span className="block h-full rounded-full bg-brand-400" style={{ width: `${pct}%` }} />
                          </span>
                        );
                      })()}
                    </td>
                    <td className="floww-td"><InvoiceStatusChip status={row.status} /></td>
                    <td className="floww-td text-right">
                      <span className="inline-flex items-center gap-1.5">
                        {row.inv.baseStatus === 'draft' && (
                          <Button size="sm" variant="secondary" onClick={() => void markSent.mutateAsync(row.inv.id).then(() => undefined).catch(() => undefined)}>Mark sent</Button>
                        )}
                        {row.due > 0 && row.inv.baseStatus === 'sent' && (
                          <Button size="sm" variant="outline" onClick={() => setPaymentFor(row.inv)}>Payment</Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => setDetailId(row.inv.id)}>View</Button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Card>

      {invoices.data && invoices.data.length > 0 && (
        <Card className="mt-6">
          <CardHeader
            title="Collections overview"
            subtitle="Where your money sits, how long it has been waiting, and whom to call first"
          />
          <CardBody className="grid gap-6 lg:grid-cols-3">
            {/* Invoice status distribution */}
            <div>
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-ink-faint">Invoice status</p>
              <div className="space-y-2.5">
                {statusCounts.map(({ status, count }) => {
                  const pct = withDerived.length > 0 ? Math.round((count / withDerived.length) * 100) : 0;
                  const barTone: Record<DerivedInvoiceStatus, string> = {
                    draft: 'bg-ink-faint/50',
                    unpaid: 'bg-info-400',
                    partial: 'bg-info-500',
                    paid: 'bg-brand-500',
                    overdue: 'bg-danger-500',
                  };
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setStatusFilter(status)}
                      className="group block w-full rounded-lg text-left"
                      aria-label={`Show ${DERIVED_STATUS_LABELS[status]} invoices`}
                    >
                      <span className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink transition-colors group-hover:text-brand-600">{DERIVED_STATUS_LABELS[status]}</span>
                        <span className="tabular-nums text-ink-soft">{count} · {pct}%</span>
                      </span>
                      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-canvas ring-1 ring-inset ring-line/60">
                        <span className={cn('block h-full rounded-full transition-all', barTone[status])} style={{ width: `${pct}%` }} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Overdue aging */}
            <div>
              <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-faint">
                <Clock3 className="h-3.5 w-3.5" aria-hidden /> Overdue money by age
              </p>
              {collections.buckets.every((b) => b.count === 0) ? (
                <p className="rounded-xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-sm font-semibold text-brand-700">
                  Nothing is overdue right now — every sent invoice is inside its due date.
                </p>
              ) : (
                <div className="space-y-2">
                  {collections.buckets.map((b) => (
                    <button
                      key={b.label}
                      type="button"
                      onClick={() => setDateFilter('overdue')}
                      disabled={b.count === 0}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors',
                        b.count === 0 ? 'border-line bg-canvas/40 opacity-60' : 'border-line bg-surface hover:border-danger-100 hover:bg-danger-50/40',
                      )}
                    >
                      <span>
                        <span className="block text-sm font-bold text-ink">{b.label}</span>
                        <span className="block text-xs text-ink-soft">{b.count} invoice{b.count === 1 ? '' : 's'}</span>
                      </span>
                      <span className="text-sm font-extrabold tabular-nums text-danger-600">{fmt(b.amount)}</span>
                    </button>
                  ))}
                  <p className="text-2xs text-ink-faint">Older overdue money is harder to collect — start with the 90+ days bucket.</p>
                </div>
              )}
            </div>

            {/* Top outstanding customers */}
            <div>
              <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-faint">
                <Users className="h-3.5 w-3.5" aria-hidden /> Top outstanding customers
              </p>
              {collections.topDebtors.length === 0 ? (
                <p className="rounded-xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-sm font-semibold text-brand-700">
                  No outstanding balances — everyone has paid in full.
                </p>
              ) : (
                <div className="space-y-2">
                  {collections.topDebtors.map((d, i) => (
                    <button
                      key={d.name}
                      type="button"
                      onClick={() => {
                        setQuery(d.name);
                        setStatusFilter('all');
                        setDateFilter('all');
                      }}
                      className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-left transition-colors hover:border-brand-200 hover:bg-brand-50/40"
                      aria-label={`Filter invoices for ${d.name}`}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-2xs font-extrabold text-brand-700" aria-hidden>
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink">{d.name}</span>
                        <span className="block text-xs text-ink-soft">click to see their invoices</span>
                      </span>
                      <span className="text-sm font-extrabold tabular-nums text-ink">{fmt(d.due)}</span>
                    </button>
                  ))}
                  <p className="flex items-start gap-1.5 text-2xs text-ink-faint">
                    <Wallet className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                    These three hold {fmt(collections.topDebtors.reduce((a, d) => a + d.due, 0))} of the {fmt(summary.overdueAmount)} overdue.
                  </p>
                </div>
              )}
            </div>
          </CardBody>
        </Card>
      )}

      <InvoiceFormDialog
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setNewFor(null);
        }}
        initial={editing}
        initialCustomerId={newFor}
        customers={customers.data ?? []}
        onSaved={(id) => setDetailId(id)}
      />

      <Dialog
        open={detailId !== null && detailInvoice !== null}
        onClose={() => setDetailId(null)}
        title="Invoice details"
        size="xl"
      >
        {detailInvoice && detailId && (
          <div data-invoice-print-wrap className="-mx-5 -my-4">
            <InvoiceDetailPanel
              invoice={detailInvoice}
              customer={detailCustomer}
              currency={workspace.data?.currency ?? 'BDT'}
              businessName={workspace.data?.name ?? ''}
              onEdit={() => {
                setEditing(detailInvoice);
                setDetailId(null);
                setFormOpen(true);
              }}
              onRecordPayment={() => setPaymentFor(detailInvoice)}
              onMarkSent={() =>
                void markSent
                  .mutateAsync(detailInvoice.id)
                  .then(() => undefined)
                  .catch(() => undefined)
              }
              onDelete={() => setDeleting(detailInvoice)}
              onDuplicate={detailInvoice.baseStatus !== 'draft' ? () => void duplicateInvoice(detailInvoice) : undefined}
              onRemovePayment={(paymentId) => setRemovingPayment(paymentId)}
            />
          </div>
        )}
      </Dialog>

      <PaymentDialog open={paymentFor !== null} onClose={() => setPaymentFor(null)} invoice={paymentFor} />

      <ConfirmDialog
        open={removingPayment !== null}
        onClose={() => setRemovingPayment(null)}
        title="Remove payment?"
        message={`${fmt(detailInvoice?.payments.find((p) => p.id === removingPayment)?.amount ?? 0)} will be removed from ${detailInvoice?.number ?? ''}. The invoice balance goes back up accordingly.`}
        confirmLabel="Remove payment"
        onConfirm={async () => {
          if (detailInvoice && removingPayment) {
            await removePayment.mutateAsync({ invoiceId: detailInvoice.id, paymentId: removingPayment });
          }
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete draft invoice?"
        message={`Draft ${deleting?.number ?? ''} will be permanently deleted. This cannot be undone. Sent invoices cannot be deleted.`}
        confirmLabel="Delete draft"
        onConfirm={async () => {
          if (deleting) {
            setDetailId(null);
            await deleteInvoice.mutateAsync(deleting.id);
          }
        }}
      />
    </>
  );
}

function SortIcon({ active, dir }: { active: boolean; dir: 'asc' | 'desc' }) {
  if (!active) return <ArrowUpDown className="h-3 w-3" aria-hidden />;
  return dir === 'asc' ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />;
}
