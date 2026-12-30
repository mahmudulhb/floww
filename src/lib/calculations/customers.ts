import type { InvoiceWithRelations } from '@/types';
import { amountDue, computeInvoiceTotals, derivedStatusOf, totalPaid } from './invoice';

/**
 * Customer directory logic — pure functions, unit tested.
 *
 * A draft is not yet a bill: it is excluded from billed/outstanding/overdue so
 * the directory never chases money that has not actually been invoiced.
 */

export interface CustomerRowStats {
  invoiceCount: number;
  billedMinor: number;
  outstandingMinor: number;
  overdueMinor: number;
  /** Latest issue date across the customer's invoices (drafts included). */
  lastPurchaseISO: string | null;
}

/** Aggregated money stats for one customer, derived from their invoices. */
export function customerRowStats(
  invoices: InvoiceWithRelations[],
  today: string,
): CustomerRowStats {
  let billed = 0;
  let outstanding = 0;
  let overdue = 0;
  let lastPurchaseISO: string | null = null;

  for (const inv of invoices) {
    const totals = computeInvoiceTotals(inv);
    const paid = totalPaid(inv.payments);
    const due = amountDue(totals.total, paid);

    if (lastPurchaseISO === null || inv.issueDate > lastPurchaseISO) lastPurchaseISO = inv.issueDate;
    if (inv.baseStatus === 'draft') continue;

    billed += totals.total;
    outstanding += due;
    if (due > 0 && derivedStatusOf(inv, inv.payments, today) === 'overdue') overdue += due;
  }

  return {
    invoiceCount: invoices.length,
    billedMinor: billed,
    outstandingMinor: outstanding,
    overdueMinor: overdue,
    lastPurchaseISO,
  };
}

export type CustomerSortKey = 'name' | 'recent' | 'invoices' | 'outstanding';

export const CUSTOMER_SORT_LABELS: Record<CustomerSortKey, string> = {
  name: 'Name (A–Z)',
  recent: 'Newest first',
  invoices: 'Most invoices',
  outstanding: 'Highest outstanding',
};

export function compareCustomers(
  a: { name: string; createdAt: string; stats: CustomerRowStats },
  b: { name: string; createdAt: string; stats: CustomerRowStats },
  key: CustomerSortKey,
): number {
  const byName = a.name.localeCompare(b.name);
  switch (key) {
    case 'recent':
      return b.createdAt.localeCompare(a.createdAt) || byName;
    case 'invoices':
      return b.stats.invoiceCount - a.stats.invoiceCount || byName;
    case 'outstanding':
      return b.stats.outstandingMinor - a.stats.outstandingMinor || byName;
    default:
      return byName;
  }
}
