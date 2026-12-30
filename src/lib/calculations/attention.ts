import type { Complaint, DerivedInvoiceStatus, InvoiceWithRelations, Lead, Product, Workspace } from '@/types';
import { computeInvoiceTotals, amountDue, totalPaid, deriveInvoiceStatus, DERIVED_STATUS_LABELS } from './invoice';
import { stockStatus, STOCK_STATUS_LABELS, suggestedReorderQty } from './stock';
import { leadNeedsFollowUp, followUpDateStatus } from './leads';
import { daysFromToday, formatDate } from '@/lib/date';
import { formatCurrency } from '@/lib/formatters/currency';
import { COMPLAINT_PRIORITY_LABELS } from './complaints';

/**
 * The "Attention required" engine: derives a prioritized action list from current
 * records only — nothing is invented, nothing is stored. Also powers the
 * notification bell.
 */

export type AttentionKind = 'invoice_overdue' | 'stock_low' | 'stock_out' | 'lead_followup' | 'complaint_urgent';

/** Business area a notification belongs to — powers the bell's filter tabs. */
export type AttentionGroup = 'money' | 'stock' | 'sales' | 'customers';

/** Chip tone for the scannable "when" label on each notification. */
export type AttentionTimeTone = 'danger' | 'amber' | 'info' | 'violet';

export interface AttentionItem {
  kind: AttentionKind;
  /** Lower = more urgent (sorted first). */
  severity: number;
  title: string;
  detail: string;
  route: string;
  actionLabel: string;
  entityId: string;
  searchParam: string;
  /** Business area — Money / Stock / Sales / Customers. */
  group: AttentionGroup;
  /** Short scannable "when" chip, e.g. "3 days overdue", "Reorder now". */
  timeLabel: string;
  /** Chip color for `timeLabel`. */
  timeTone: AttentionTimeTone;
  /**
   * State fingerprint of the underlying record (balance, stock level, …).
   * "Done" hides an item until this changes — a new payment, a restock or a
   * resolution updates it, and a still-unresolved condition then alerts again.
   */
  signature: string;
}

export const ATTENTION_GROUP_LABELS: Record<AttentionGroup, string> = {
  money: 'Money',
  stock: 'Stock',
  sales: 'Sales',
  customers: 'Customers',
};

/** Stable identity of a notification, used for snoozing/dismissing. */
export function attentionKey(item: Pick<AttentionItem, 'kind' | 'entityId'>): string {
  return `${item.kind}:${item.entityId}`;
}

export function buildAttentionItems(params: {
  invoices: readonly InvoiceWithRelations[];
  products: readonly Product[];
  leads: readonly Lead[];
  complaints: readonly Complaint[];
  workspace: Workspace;
  today: string;
}): AttentionItem[] {
  const { invoices, products, leads, complaints, workspace, today } = params;
  const items: AttentionItem[] = [];
  const fmt = (minor: number) => formatCurrency(minor, workspace.currency);

  for (const invoice of invoices) {
    const totals = computeInvoiceTotals(invoice);
    const paid = totalPaid(invoice.payments);
    const status = deriveInvoiceStatus({
      baseStatus: invoice.baseStatus,
      total: totals.total,
      paid,
      dueDate: invoice.dueDate,
      today,
      paymentCount: invoice.payments.length,
    });
    if (status === 'overdue') {
      const daysLate = -daysFromToday(invoice.dueDate, today);
      items.push({
        kind: 'invoice_overdue',
        severity: 0,
        title: `Invoice ${invoice.number} is ${daysLate === 1 ? '1 day' : `${daysLate} days`} overdue`,
        detail: `${fmt(amountDue(totals.total, paid))} outstanding`,
        route: '/cash-flow',
        actionLabel: 'View invoice',
        entityId: invoice.id,
        searchParam: `invoice=${invoice.id}`,
        group: 'money',
        timeLabel: daysLate === 1 ? '1 day overdue' : `${daysLate} days overdue`,
        timeTone: 'danger',
        signature: `due:${amountDue(totals.total, paid)}`,
      });
    }
  }

  for (const product of products) {
    if (product.archived) continue;
    const status = stockStatus(product.currentStock, product.reorderLevel);
    if (status === 'out_of_stock') {
      items.push({
        kind: 'stock_out',
        severity: 1,
        title: `${product.name} is out of stock`,
        detail: `Reorder level ${product.reorderLevel} ${product.unitLabel}`,
        route: '/inventory',
        actionLabel: 'Restock',
        entityId: product.id,
        searchParam: `product=${product.id}`,
        group: 'stock',
        timeLabel: 'Out of stock',
        timeTone: 'danger',
        signature: `stock:${product.currentStock}`,
      });
    } else if (status === 'low_stock') {
      items.push({
        kind: 'stock_low',
        severity: 2,
        title: `${product.name} is low on stock`,
        detail: `${product.currentStock} ${product.unitLabel} left (reorder at ${product.reorderLevel}) · suggested reorder: ${suggestedReorderQty(product.currentStock, product.reorderLevel)} ${product.unitLabel}`,
        route: '/inventory',
        actionLabel: 'Restock',
        entityId: product.id,
        searchParam: `product=${product.id}`,
        group: 'stock',
        timeLabel: 'Reorder now',
        timeTone: 'amber',
        signature: `stock:${product.currentStock}`,
      });
    }
  }

  for (const lead of leads) {
    if (leadNeedsFollowUp(lead, today)) {
      const status = followUpDateStatus(lead.nextFollowUpDate, today);
      items.push({
        kind: 'lead_followup',
        severity: 3,
        title: status === 'overdue' ? `Follow-up overdue: ${lead.name}` : `Follow-up due today: ${lead.name}`,
        detail:
          status === 'overdue'
            ? `Was scheduled for ${formatDate(lead.nextFollowUpDate)}`
            : 'Scheduled for today',
        route: '/sales',
        actionLabel: 'Contact lead',
        entityId: lead.id,
        searchParam: `lead=${lead.id}`,
        group: 'sales',
        timeLabel: status === 'overdue' ? 'Overdue' : 'Due today',
        timeTone: status === 'overdue' ? 'danger' : 'info',
        signature: `fup:${lead.nextFollowUpDate ?? ''}|${lead.lastContactedAt ?? ''}`,
      });
    }
  }

  const priorityRank: Record<Complaint['priority'], number> = { urgent: 0, high: 1, normal: 2, low: 3 };
  for (const complaint of complaints) {
    if (complaint.status !== 'resolved' && (complaint.priority === 'urgent' || complaint.priority === 'high')) {
      items.push({
        kind: 'complaint_urgent',
        severity: 3.5 + priorityRank[complaint.priority] * 0.5,
        title: `${COMPLAINT_PRIORITY_LABELS[complaint.priority]}-priority complaint from ${complaint.customerName}`,
        detail: complaint.message.length > 90 ? `${complaint.message.slice(0, 90)}…` : complaint.message,
        route: '/customers',
        actionLabel: 'Reply to customer',
        entityId: complaint.id,
        searchParam: `complaint=${complaint.id}`,
        group: 'customers',
        timeLabel: COMPLAINT_PRIORITY_LABELS[complaint.priority],
        timeTone: 'violet',
        signature: `c:${complaint.status}|${complaint.priority}`,
      });
    }
  }

  return items.sort((a, b) => a.severity - b.severity || a.entityId.localeCompare(b.entityId));
}

/* --------------------------- Snooze / dismiss logic --------------------------- */
/**
 * Snoozing hides a notification until a local date (inclusive) without touching
 * any records. The map lives in localStorage — pure helpers here, storage in the
 * useAttention hook — so snoozed items automatically return after the date
 * passes and stale entries are pruned on load.
 */

/** Pure: is this notification currently snoozed (hidden) on `today`? */
export function isSnoozedUntil(map: Readonly<Record<string, string>>, key: string, today: string): boolean {
  const until = map[key];
  if (!until) return false;
  return daysFromToday(until, today) >= 0;
}

/** Pure: drop entries whose snooze date has passed. */
export function pruneSnoozeMap(map: Readonly<Record<string, string>>, today: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, until] of Object.entries(map)) {
    if (typeof until === 'string' && daysFromToday(until, today) >= 0) out[key] = until;
  }
  return out;
}

/* -------------------------------- Done logic -------------------------------- */

/**
 * "Done" hides a notification until its record changes. The map stores the
 * item's `signature` at dismissal time: a matching signature stays hidden,
 * while a changed record (new payment, restock, new follow-up date, priority
 * change) produces a different signature and alerts again — exactly the
 * moment there is something new to look at.
 */
export function isMarkedDone(
  map: Readonly<Record<string, string>>,
  item: Pick<AttentionItem, 'kind' | 'entityId' | 'signature'>,
): boolean {
  return map[attentionKey(item)] === item.signature;
}

export function statusLabelFor(status: DerivedInvoiceStatus): string {
  return DERIVED_STATUS_LABELS[status];
}

export const STOCK_STATUS_LABEL_MAP = STOCK_STATUS_LABELS;

/* ------------------------------ Page grouping ------------------------------- */

/** Items at or below this severity are "critical" (overdue money, stock-outs). */
export const CRITICAL_SEVERITY_THRESHOLD = 1;

export interface SeveritySections {
  /** Overdue invoices and stock-outs — money is bleeding or sales are blocked. */
  critical: AttentionItem[];
  /** Everything else: low stock, due follow-ups, high-priority complaints. */
  attention: AttentionItem[];
}

/**
 * Split a sorted attention list into the two sections the notifications page
 * shows. Input order is preserved within each section (callers pass the
 * engine's severity-sorted list, so both sections stay urgency-ordered).
 */
export function splitAttentionBySeverity(items: readonly AttentionItem[]): SeveritySections {
  const critical: AttentionItem[] = [];
  const attention: AttentionItem[] = [];
  for (const item of items) {
    if (item.severity <= CRITICAL_SEVERITY_THRESHOLD) critical.push(item);
    else attention.push(item);
  }
  return { critical, attention };
}
