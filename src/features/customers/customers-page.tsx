import { usePageTitle } from '@/hooks/usePageTitle';
import { useMoney } from '@/hooks/useMoney';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { MessageSquareHeart, Plus, Search, X, Users, UserRound, Pencil, Trash2, Mail, Phone, Building2, FileText, AlertTriangle, CheckCircle2, Tags, Download, ReceiptText, ArrowRight } from 'lucide-react';
import type { Complaint, ComplaintStatus, Customer, InvoiceWithRelations } from '@/types';
import { COMPLAINT_CATEGORY_LABELS, COMPLAINT_STATUS_LABELS } from '@/lib/calculations/complaints';
import { compareCustomers, CUSTOMER_SORT_LABELS, customerRowStats, type CustomerRowStats, type CustomerSortKey } from '@/lib/calculations/customers';


import { formatDate, formatDateTime, localDateOfTimestamp, todayISO } from '@/lib/date';
import { fromMinor } from '@/lib/calculations/money';
import { downloadCSV } from '@/lib/download';
import { computeInvoiceTotals, totalPaid, amountDue, derivedStatusOf } from '@/lib/calculations/invoice';
import { useCustomers, useComplaints, useCreateCustomer, useDeleteComplaint, useInvoices, useUpdateCustomer, useWorkspace, withToast, useDeleteCustomer } from '@/hooks/useData';
import { Card, CardBody, PageHeader, StatCard, EmptyState, Skeleton, TableWrap, Chip, QueryErrorState } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/inputs';
import { CategoryChip, ComplaintStatusChip, PriorityChip } from '@/components/ui/status-chips';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/inputs';
import { ComplaintFormDialog } from './complaint-form-dialog';
import { ComplaintDetailDialog } from './complaint-detail-dialog';
import { matchesQuery } from '@/lib/utils';

type TabKey = 'inbox' | 'customers';

/** Customer Care: complaint inbox + shared customer directory. */
export function CustomersPage() {
  usePageTitle('Customer Care');
  const complaints = useComplaints();
  const { fmt } = useMoney();
  const customers = useCustomers();
  const invoices = useInvoices();
  const deleteComplaint = useDeleteComplaint();
  const deleteCustomer = useDeleteCustomer();
  const [searchParams, setSearchParams] = useSearchParams();
  // Reply drafts sign with the real workspace name — never a hardcoded store name.
  const workspace = useWorkspace();
  const workspaceName = workspace.data?.name ?? 'Floww';

  const [tab, setTab] = useState<TabKey>(() => (searchParams.get('tab') === 'customers' ? 'customers' : 'inbox'));
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Complaint | null>(null);
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('complaint'));
  const [deleting, setDeleting] = useState<Complaint | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ComplaintStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'high_priority'>('all');

  // Customer directory state
  const [customerFormOpen, setCustomerFormOpen] = useState(false);
  const [customerEditing, setCustomerEditing] = useState<Customer | null>(null);
  const [customerDetail, setCustomerDetail] = useState<Customer | null>(null);
  const [customerDeleting, setCustomerDeleting] = useState<Customer | null>(null);
  const [customerSort, setCustomerSort] = useState<CustomerSortKey>('outstanding');

  useEffect(() => {
    const complaintId = searchParams.get('complaint');
    const urlTab = searchParams.get('tab');
    if (urlTab === 'customers') setTab('customers');
    const customerId = searchParams.get('customer');
    if (customerId && customers.data) {
      setTab('customers');
      const found = customers.data.find((c) => c.id === customerId);
      if (found) setCustomerDetail(found);
    }
    if (complaintId) {
      setDetailId(complaintId);
      setTab('inbox');
    }
    // Clear the URL only once every param has been handled. `?customer=` needs
    // customers.data to resolve the record — wiping the params before the query
    // finishes would silently drop the deep link on a cold load or cache reset.
    const waitingForData = Boolean(customerId) && !customers.data;
    if (!waitingForData && searchParams.toString() !== '') setSearchParams({}, { replace: true });
  }, [searchParams, customers.data, setSearchParams]);

  const all = useMemo(() => complaints.data ?? [], [complaints.data]);

  const summary = useMemo(() => {
    const open = all.filter((c) => c.status !== 'resolved');
    return {
      open: open.length,
      urgent: open.filter((c) => c.priority === 'urgent' || c.priority === 'high').length,
      flagged: all.filter((c) => c.flagged).length,
      resolved: all.filter((c) => c.status === 'resolved').length,
    };
  }, [all]);

  const filteredComplaints = useMemo(() => {
    const q = query.trim();
    return all.filter((c) => {
      if (q && !(matchesQuery(c.customerName, q) || matchesQuery(c.message, q))) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (priorityFilter === 'high_priority' && c.priority !== 'urgent' && c.priority !== 'high') return false;
      return true;
    });
  }, [all, query, statusFilter, categoryFilter, priorityFilter]);

  // Directory stats per customer: billed / outstanding / overdue / last purchase,
  // derived once from invoices (drafts excluded — a draft is not yet a bill).
  const statsById = useMemo(() => {
    const today = todayISO();
    const map = new Map<string, CustomerRowStats>();
    for (const c of customers.data ?? []) {
      map.set(c.id, customerRowStats((invoices.data ?? []).filter((inv) => inv.customerId === c.id), today));
    }
    return map;
  }, [customers.data, invoices.data]);

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = (customers.data ?? []).filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.company ?? '').toLowerCase().includes(q) ||
        (c.phone ?? '').includes(q) ||
        (c.email ?? '').toLowerCase().includes(q),
    );
    return matching.sort((a, b) =>
      compareCustomers(
        { name: a.name, createdAt: a.createdAt, stats: statsById.get(a.id) ?? customerRowStats([], todayISO()) },
        { name: b.name, createdAt: b.createdAt, stats: statsById.get(b.id) ?? customerRowStats([], todayISO()) },
        customerSort,
      ),
    );
  }, [customers.data, query, customerSort, statsById]);

  const activeFilters = query !== '' || statusFilter !== 'all' || categoryFilter !== 'all' || priorityFilter !== 'all';

  // Directory export: the customers currently shown, with their derived money stats.
  const exportCustomersCSV = () => {
    const rows = filteredCustomers.map((c) => {
      const s = statsById.get(c.id);
      return {
        name: c.name,
        business: c.company ?? '',
        phone: c.phone ?? '',
        email: c.email ?? '',
        invoices: s?.invoiceCount ?? 0,
        billed: fromMinor(s?.billedMinor ?? 0),
        outstanding: fromMinor(s?.outstandingMinor ?? 0),
        overdue: fromMinor(s?.overdueMinor ?? 0),
        last_purchase: s?.lastPurchaseISO ?? '',
        added: localDateOfTimestamp(c.createdAt),
      };
    });
    downloadCSV(`floww-customers-${todayISO()}.csv`, rows);
    toast.success(`${rows.length} customers exported to CSV.`);
  };

  return (
    <>
      <PageHeader
        title="Customer Care"
        actions={
          <span className="inline-flex items-center gap-2">
            {tab === 'customers' && (
              <Button variant="outline" disabled={filteredCustomers.length === 0} onClick={exportCustomersCSV}>
                <Download className="h-4 w-4" aria-hidden /> Export CSV
              </Button>
            )}
            {tab === 'inbox' ? (
              <Button
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden /> Add feedback / message
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setCustomerEditing(null);
                  setCustomerFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden /> Add customer
              </Button>
            )}
          </span>
        }
      >
        <div className="mt-4 inline-flex rounded-xl border border-line bg-surface p-1 shadow-soft" role="tablist" aria-label="Customer care sections">
          {(
            [
              { key: 'inbox' as TabKey, label: 'Inbox', icon: MessageSquareHeart, count: summary.open },
              { key: 'customers' as TabKey, label: 'Customers', icon: Users, count: customers.data?.length ?? 0 },
            ]
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                tab === t.key ? 'bg-brand-50 text-brand-700' : 'text-ink-soft hover:text-ink'
              }`}
            >
              <t.icon className="h-4 w-4" aria-hidden />
              {t.label}
              <span className={`rounded-full px-1.5 text-2xs font-bold ${tab === t.key ? 'bg-brand-100 text-brand-700' : 'bg-canvas text-ink-faint'}`}>{t.count}</span>
            </button>
          ))}
        </div>
      </PageHeader>

      {tab === 'inbox' ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard
              label="Open feedback"
              value={String(summary.open)}
              hint={`${summary.flagged} flagged as complaints`}
              tone="blue"
              icon={<MessageSquareHeart className="h-5 w-5" aria-hidden />}
              loading={complaints.isLoading}
              onClick={() => {
                setStatusFilter('all');
                setPriorityFilter('all');
                setCategoryFilter('all');
                setQuery('');
              }}
            />
            <StatCard
              label="High / urgent"
              value={String(summary.urgent)}
              hint="Need a response first"
              tone={summary.urgent > 0 ? 'red' : 'green'}
              icon={<AlertTriangle className="h-5 w-5" aria-hidden />}
              loading={complaints.isLoading}
              onClick={() => setPriorityFilter('high_priority')}
            />
            <StatCard
              label="Resolved"
              value={String(summary.resolved)}
              hint="Well handled"
              tone="green"
              icon={<CheckCircle2 className="h-5 w-5" aria-hidden />}
              loading={complaints.isLoading}
              onClick={() => setStatusFilter('resolved')}
            />
            <StatCard
              label="Categories seen"
              value={String(new Set(all.map((c) => c.category)).size)}
              hint="Across all feedback"
              tone="neutral"
              icon={<Tags className="h-5 w-5" aria-hidden />}
              loading={complaints.isLoading}
            />
          </div>

          <Card className="mt-6">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
              <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden />
                <Input aria-label="Search feedback" placeholder="Search customer or message…" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              <Select aria-label="Filter by status" className="w-auto min-w-[160px]" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
                <option value="all">All statuses</option>
                {(Object.keys(COMPLAINT_STATUS_LABELS) as ComplaintStatus[]).map((s) => (
                  <option key={s} value={s}>{COMPLAINT_STATUS_LABELS[s]}</option>
                ))}
              </Select>
              <Select aria-label="Filter by category" className="w-auto min-w-[160px]" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="all">All categories</option>
                {(Object.keys(COMPLAINT_CATEGORY_LABELS) as Array<Complaint['category']>).map((c) => (
                  <option key={c} value={c}>{COMPLAINT_CATEGORY_LABELS[c]}</option>
                ))}
              </Select>
              <Select aria-label="Filter by priority" className="w-auto min-w-[150px]" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as typeof priorityFilter)}>
                <option value="all">All priorities</option>
                <option value="high_priority">High & urgent only</option>
              </Select>
              {activeFilters && (
                <Button variant="ghost" size="sm" onClick={() => { setQuery(''); setStatusFilter('all'); setCategoryFilter('all'); setPriorityFilter('all'); }}>
                  <X className="h-3.5 w-3.5" aria-hidden /> Clear
                </Button>
              )}
              <span className="ml-auto text-xs text-ink-faint">{filteredComplaints.length} of {all.length}</span>
            </div>

          {complaints.isError ? (
            <CardBody>
              <QueryErrorState onRetry={() => void complaints.refetch()} />
            </CardBody>
          ) : complaints.isLoading ? (
              <CardBody className="space-y-3">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
              </CardBody>
            ) : filteredComplaints.length === 0 ? (
              <CardBody>
                <EmptyState
                  icon={<MessageSquareHeart className="h-6 w-6" aria-hidden />}
                  title={activeFilters ? 'No feedback matches these filters' : 'No customer feedback yet'}
                  description={activeFilters ? 'Try clearing the search or filters.' : undefined}
                  action={!activeFilters ? (
                    <Button onClick={() => { setEditing(null); setFormOpen(true); }}>
                      <Plus className="h-4 w-4" aria-hidden /> Add feedback
                    </Button>
                  ) : undefined}
                />
              </CardBody>
            ) : (
              <ul className="divide-y divide-line">
                {filteredComplaints.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setDetailId(c.id)}
                      className="block w-full px-4 py-3.5 text-left transition-colors hover:bg-canvas/70 sm:px-5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink">{c.customerName}</span>
                        <CategoryChip category={c.category} />
                        <PriorityChip priority={c.priority} />
                        <ComplaintStatusChip status={c.status} />
                        {c.assignedTo && <Chip tone="gray">→ {c.assignedTo}</Chip>}
                        <span className="ml-auto text-xs text-ink-faint">{formatDateTime(c.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-sm text-ink-soft">{c.message}</p>
                      {c.replyDraft && <p className="mt-1 text-2xs font-semibold text-brand-600">✓ draft reply saved</p>}
                    </button>
                    <div className="flex justify-end px-4 pb-2 sm:px-5">
                      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setEditing(c); setFormOpen(true); }}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setDeleting(c); }}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : (
        /* Customers tab */
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
            <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden />
              <Input aria-label="Search customers" placeholder="Search name, phone, business…" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <Select aria-label="Sort customers" className="w-auto min-w-[160px]" value={customerSort} onChange={(e) => setCustomerSort(e.target.value as CustomerSortKey)}>
              {Object.entries(CUSTOMER_SORT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
            {query && (
              <Button variant="ghost" size="sm" onClick={() => setQuery('')}>
                <X className="h-3.5 w-3.5" aria-hidden /> Clear
              </Button>
            )}
            <span className="ml-auto text-xs text-ink-faint">{filteredCustomers.length} of {customers.data?.length ?? 0}</span>
          </div>

          {customers.isError ? (
            <CardBody>
              <QueryErrorState onRetry={() => void customers.refetch()} />
            </CardBody>
          ) : customers.isLoading ? (
            <CardBody className="space-y-3">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
            </CardBody>
          ) : filteredCustomers.length === 0 ? (
            <CardBody>
              <EmptyState
                icon={<Users className="h-6 w-6" aria-hidden />}
                title="No customers found"
                description="Shared with Cash Flow."
                action={
                  <Button onClick={() => { setCustomerEditing(null); setCustomerFormOpen(true); }}>
                    <Plus className="h-4 w-4" aria-hidden /> Add customer
                  </Button>
                }
              />
            </CardBody>
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <th className="floww-th">Customer</th>
                  <th className="floww-th">Business</th>
                  <th className="floww-th">Contact</th>
                  <th className="floww-th text-right">Invoices</th>
                  <th className="floww-th text-right">Outstanding</th>
                  <th className="floww-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.map((c) => {
                  const s = statsById.get(c.id);
                  const outstanding = s?.outstandingMinor ?? 0;
                  const overdue = s?.overdueMinor ?? 0;
                  return (
                    <tr key={c.id} className="floww-table-row">
                      <td className="floww-td">
                        <button type="button" className="font-bold text-ink hover:text-brand-600 hover:underline underline-offset-2" onClick={() => setCustomerDetail(c)}>
                          {c.name}
                        </button>
                      </td>
                      <td className="floww-td">{c.company ?? '—'}</td>
                      <td className="floww-td">
                        <span className="flex flex-col text-xs text-ink-soft">
                          {c.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" aria-hidden />{c.phone}</span>}
                          {c.email && <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" aria-hidden />{c.email}</span>}
                          {!c.phone && !c.email && '—'}
                        </span>
                      </td>
                      <td className="floww-td text-right tabular-nums">{s?.invoiceCount ?? 0}</td>
                      <td
                        className={`floww-td text-right font-bold tabular-nums ${outstanding > 0 ? 'text-danger-600' : 'text-ink-soft'}`}
                        title={overdue > 0 ? `${fmt(overdue)} of this is overdue` : undefined}
                      >
                        {outstanding > 0 ? (
                          <span className="flex flex-col items-end">
                            <span>{fmt(outstanding)}</span>
                            {overdue > 0 && <span className="text-2xs font-bold text-danger-500">incl. {fmt(overdue)} overdue</span>}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="floww-td text-right">
                        <Button size="sm" variant="ghost" onClick={() => { setCustomerEditing(c); setCustomerFormOpen(true); }} aria-label={`Edit ${c.name}`}>
                          <Pencil className="h-4 w-4" aria-hidden />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
          )}
        </Card>
      )}

      <ComplaintFormDialog open={formOpen} onClose={() => setFormOpen(false)} customers={customers.data ?? []} initial={editing} onSaved={(id) => setDetailId(id)} />

      <ComplaintDetailDialog
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        complaint={all.find((c) => c.id === detailId) ?? null}
        customers={customers.data ?? []}
        invoices={invoices.data ?? []}
        workspaceName={workspaceName}
      />

      <CustomerFormDialog
        open={customerFormOpen}
        onClose={() => setCustomerFormOpen(false)}
        initial={customerEditing}
        onSaved={() => undefined}
      />

      <CustomerDetailDialog
        open={customerDetail !== null}
        onClose={() => setCustomerDetail(null)}
        customer={customerDetail}
        invoices={invoices.data ?? []}
        complaints={all}
        onDelete={() => setCustomerDeleting(customerDetail)}
        onEdit={() => {
          setCustomerEditing(customerDetail);
          setCustomerDetail(null);
          setCustomerFormOpen(true);
        }}
      />

      <ConfirmDialog
        open={customerDeleting !== null}
        onClose={() => setCustomerDeleting(null)}
        title="Remove customer?"
        message={`“${customerDeleting?.name ?? ''}” will be removed from the directory. A customer who has invoices cannot be removed.`}
        confirmLabel="Remove customer"
        onConfirm={async () => {
          if (customerDeleting) {
            await deleteCustomer.mutateAsync(customerDeleting.id);
            setCustomerDetail(null);
          }
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Remove feedback?"
        message="This feedback record will be permanently removed from the inbox."
        confirmLabel="Remove"
        onConfirm={async () => {
          if (deleting) await deleteComplaint.mutateAsync(deleting.id);
        }}
      />
    </>
  );
}

/* --------------------------- Customer form (inline) ------------------------- */

function CustomerFormDialog({
  open,
  onClose,
  initial,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initial: Customer | null;
  onSaved: (id: string) => void;
}) {
  const createCustomer = useCreateCustomer();
  const updateCustomer = useUpdateCustomer();
  const [form, setForm] = useState({ name: '', phone: '', email: '', company: '', notes: '' });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initial) {
      setForm({ name: initial.name, phone: initial.phone ?? '', email: initial.email ?? '', company: initial.company ?? '', notes: initial.notes ?? '' });
    } else {
      setForm({ name: '', phone: '', email: '', company: '', notes: '' });
    }
  }, [open, initial]);

  const submit = async () => {
    setError(null);
    if (!form.name.trim()) {
      setError('Customer name is required.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        company: form.company.trim() || null,
        notes: form.notes.trim() || null,
      };
      if (initial) {
        await withToast(() => updateCustomer.mutateAsync({ id: initial.id, patch: payload }), 'Customer updated.');
        onSaved(initial.id);
      } else {
        const created = await withToast(() => createCustomer.mutateAsync(payload), 'Customer added.');
        onSaved(created.id);
      }
      onClose();
    } catch {
      // toast shown (duplicate phone/email warnings come from the data layer)
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? `Edit customer — ${initial.name}` : 'Add customer'}
      description="Shared with Cash Flow. Duplicate phone/email is blocked."
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button onClick={submit} loading={submitting}>{initial ? 'Save changes' : 'Add customer'}</Button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" required error={error ?? undefined} className="sm:col-span-2">
          <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Rahima Begum" />
        </Field>
        <Field label="Phone (optional)">
          <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="01XXX-XXXXXX" />
        </Field>
        <Field label="Email (optional)">
          <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="name@example.com" />
        </Field>
        <Field label="Business (optional)">
          <Input value={form.company} onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))} placeholder="Shop / company" />
        </Field>
        <Field label="Notes (optional)" className="sm:col-span-2">
          <Textarea rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Preferences, delivery habits…" />
        </Field>
      </div>
    </Dialog>
  );
}

/* --------------------------- Customer detail ------------------------------- */

function CustomerDetailDialog({
  open,
  onClose,
  customer,
  invoices,
  complaints,
  onEdit,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  customer: Customer | null;
  invoices: InvoiceWithRelations[];
  complaints: Complaint[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  const navigate = useNavigate();
  const { fmt } = useMoney();
  if (!customer) return null;
  const invs = invoices.filter((inv) => inv.customerId === customer.id);
  const related = complaints.filter((c) => c.customerId === customer.id || c.customerName === customer.name);

  // Credit-control summary: who owes how much, and when they last bought.
  let billed = 0;
  let paidTotal = 0;
  let overdueAmount = 0;
  for (const inv of invs) {
    // Same rule as the directory table: a draft is not a bill yet.
    if (inv.baseStatus === 'draft') continue;
    const totals = computeInvoiceTotals(inv);
    const paid = totalPaid(inv.payments);
    billed += totals.total;
    paidTotal += paid;
    if (derivedStatusOf(inv, inv.payments, todayISO()) === 'overdue') overdueAmount += amountDue(totals.total, paid);
  }
  const outstanding = amountDue(billed, paidTotal);
  const lastPurchase = invs.length > 0 ? invs.map((i) => i.issueDate).sort().at(-1)! : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={customer.name}
      description={customer.company ?? 'Customer'}
      size="md"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => navigate(`/cash-flow?newFor=${customer.id}`)}
              aria-label={`Create a new invoice for ${customer.name}`}
            >
              <ReceiptText className="h-4 w-4" aria-hidden /> New invoice
            </Button>
            {invs.length > 0 && (
              <Button
                variant="outline"
                onClick={() => navigate(`/cash-flow?customer=${customer.id}`)}
                aria-label={`Show all invoices for ${customer.name} in Cash Flow`}
              >
                <FileText className="h-4 w-4" aria-hidden /> View invoices
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="soft-danger" onClick={onDelete} aria-label={`Remove ${customer.name}`}>
              <Trash2 className="h-4 w-4" aria-hidden /> Remove
            </Button>
            <Button variant="outline" onClick={onEdit}>
              <Pencil className="h-4 w-4" aria-hidden /> Edit customer
            </Button>
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-3 text-sm text-ink-soft">
          {customer.phone && <span className="inline-flex items-center gap-1.5"><Phone className="h-4 w-4 text-ink-faint" aria-hidden />{customer.phone}</span>}
          {customer.email && <span className="inline-flex items-center gap-1.5"><Mail className="h-4 w-4 text-ink-faint" aria-hidden />{customer.email}</span>}
          {customer.company && <span className="inline-flex items-center gap-1.5"><Building2 className="h-4 w-4 text-ink-faint" aria-hidden />{customer.company}</span>}
          <span className="inline-flex items-center gap-1.5"><UserRound className="h-4 w-4 text-ink-faint" aria-hidden />added {formatDate(localDateOfTimestamp(customer.createdAt))}</span>
        </div>

        {customer.notes && <p className="rounded-xl border border-line bg-canvas/50 px-4 py-3 text-sm text-ink-soft">{customer.notes}</p>}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <CustomerMoneyTile label="Total billed" value={fmt(billed)} />
          <CustomerMoneyTile label="Paid to date" value={fmt(paidTotal)} tone="green" />
          <CustomerMoneyTile label="Outstanding" value={fmt(outstanding)} tone={outstanding > 0 ? 'amber' : 'neutral'} />
          <CustomerMoneyTile label="Overdue" value={fmt(overdueAmount)} tone={overdueAmount > 0 ? 'red' : 'neutral'} />
        </div>
        {lastPurchase && <p className="text-xs text-ink-faint">Last purchase {formatDate(lastPurchase)}</p>}

        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><FileText className="h-4 w-4 text-brand-500" aria-hidden /> Invoices ({invs.length})</p>
          {invs.length === 0 ? (
            <p className="text-sm text-ink-soft">
              No invoices yet for this customer. Use <span className="font-semibold text-ink">New invoice</span> below to bill them now.
            </p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {invs.map((inv) => {
                const totals = computeInvoiceTotals(inv);
                const status = derivedStatusOf(inv, inv.payments, todayISO());
                const balance = amountDue(totals.total, totalPaid(inv.payments));
                return (
                  <li key={inv.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/cash-flow?invoice=${inv.id}`)}
                      className="flex w-full flex-wrap items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-brand-50/50"
                      aria-label={`Open invoice ${inv.number} in Cash Flow`}
                    >
                      <span className="font-semibold text-ink hover:text-brand-600">{inv.number}</span>
                      <span className="text-ink-soft">{formatDate(inv.issueDate)}</span>
                      <span className="ml-auto tabular-nums font-semibold">{fmt(totals.total)}</span>
                      {balance > 0 && <span className="tabular-nums text-xs font-bold text-danger-500">due {fmt(balance)}</span>}
                      <Chip tone={status === 'paid' ? 'green' : status === 'overdue' ? 'red' : 'gray'}>{status}</Chip>
                      <ArrowRight className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><MessageSquareHeart className="h-4 w-4 text-brand-500" aria-hidden /> Feedback & complaints ({related.length})</p>
          {related.length === 0 ? (
            <p className="text-sm text-ink-soft">No complaints or feedback recorded.</p>
          ) : (
            <ul className="space-y-2">
              {related.map((c) => (
                <li key={c.id} className="rounded-xl border border-line px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <CategoryChip category={c.category} />
                    <PriorityChip priority={c.priority} />
                    <ComplaintStatusChip status={c.status} />
                    <span className="ml-auto text-xs text-ink-faint">{formatDate(localDateOfTimestamp(c.createdAt))}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{c.message}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function CustomerMoneyTile({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: 'neutral' | 'green' | 'amber' | 'red' }) {
  const toneClass = tone === 'green' ? 'text-brand-600' : tone === 'amber' ? 'text-amber-600' : tone === 'red' ? 'text-danger-600' : 'text-ink';
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
      <p className="text-2xs font-bold uppercase tracking-wide text-ink-faint">{label}</p>
      <p className={`mt-0.5 text-sm font-extrabold tabular-nums ${toneClass}`}>{value}</p>
    </div>
  );
}
