import type {
  DerivedInvoiceStatus,
  DiscountType,
  InvoiceBaseStatus,
  PaymentMethod,
  TaxType,
} from '@/types';
import { daysFromToday } from '@/lib/date';

/**
 * Invoice business logic — pure functions, unit tested.
 *
 * Money values are integer minor units. Dates are `yyyy-MM-dd` local strings,
 * so status comparisons are exact-day and timezone-proof.
 */

export interface InvoiceTotalsInput {
  items: ReadonlyArray<{ quantity: number; unitPrice: number }>;
  discountType: DiscountType;
  discountValue: number; // percent points or minor units
  taxType: TaxType;
  taxValue: number; // percent points or minor units
}

export interface InvoiceTotals {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}

function round(minor: number): number {
  return Math.round(minor);
}

/** subtotal − discount + tax, all in minor units. */
export function computeInvoiceTotals(input: InvoiceTotalsInput): InvoiceTotals {
  const subtotal = round(
    input.items.reduce((acc, item) => acc + item.quantity * item.unitPrice, 0),
  );

  let discount = 0;
  if (input.discountType === 'percent') {
    discount = round((subtotal * clampPercent(input.discountValue)) / 100);
  } else if (input.discountType === 'fixed') {
    discount = Math.min(round(input.discountValue), subtotal);
  }

  const taxableBase = subtotal - discount;
  let tax = 0;
  if (input.taxType === 'percent') {
    tax = round((taxableBase * clampPercent(input.taxValue)) / 100);
  } else if (input.taxType === 'fixed') {
    tax = round(input.taxValue);
  }

  return { subtotal, discount, tax, total: taxableBase + tax };
}

function clampPercent(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function totalPaid(payments: ReadonlyArray<{ amount: number }>): number {
  return payments.reduce((acc, p) => acc + p.amount, 0);
}

export function amountDue(total: number, paid: number): number {
  return Math.max(0, total - paid);
}

export function amountDueOf(
  invoice: { items: ReadonlyArray<{ quantity: number; unitPrice: number }>; discountType: DiscountType; discountValue: number; taxType: TaxType; taxValue: number },
  payments: ReadonlyArray<{ amount: number }>,
): number {
  const totals = computeInvoiceTotals(invoice);
  return amountDue(totals.total, totalPaid(payments));
}

/**
 * Derive the display status.
 *
 * Rules (in order):
 *  - draft      → never sent
 *  - paid       → remaining balance ≤ 0 (a paid invoice can NEVER be overdue)
 *  - overdue    → balance > 0 AND due date strictly before today AND has been sent
 *  - partial    → balance > 0 AND at least one payment recorded
 *  - unpaid     → balance > 0, sent, no payments, not past due
 */
export function deriveInvoiceStatus(params: {
  baseStatus: InvoiceBaseStatus;
  total: number;
  paid: number;
  dueDate: string;
  today: string;
  paymentCount: number;
}): DerivedInvoiceStatus {
  const { baseStatus, total, paid, dueDate, today, paymentCount } = params;
  if (baseStatus === 'draft') return 'draft';
  const due = total - paid;
  if (due <= 0) return 'paid';
  if (dueDate < today) return 'overdue';
  if (paymentCount > 0) return 'partial';
  return 'unpaid';
}

export function derivedStatusOf(
  invoice: { baseStatus: InvoiceBaseStatus; dueDate: string; items: ReadonlyArray<{ quantity: number; unitPrice: number }>; discountType: DiscountType; discountValue: number; taxType: TaxType; taxValue: number },
  payments: ReadonlyArray<{ amount: number }>,
  today: string,
): DerivedInvoiceStatus {
  const totals = computeInvoiceTotals(invoice);
  return deriveInvoiceStatus({
    baseStatus: invoice.baseStatus,
    total: totals.total,
    paid: totalPaid(payments),
    dueDate: invoice.dueDate,
    today,
    paymentCount: payments.length,
  });
}

/** Generate a readable, unique invoice number like `INV-2026-014`. */
export function nextInvoiceNumber(existing: ReadonlyArray<{ number: string }>, todayYear: number): string {
  const prefix = `INV-${todayYear}-`;
  let max = 0;
  for (const inv of existing) {
    if (inv.number.startsWith(prefix)) {
      const n = Number(inv.number.slice(prefix.length));
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

/** Convenience for the invoice form: a fresh invoice number based on existing records. */
export function suggestInvoiceNumber(existing: ReadonlyArray<{ number: string }>): string {
  return nextInvoiceNumber(existing, new Date().getFullYear());
}

/** Guard: a payment may never exceed the remaining balance. */
export function validatePaymentAmount(paymentMinor: number, dueMinor: number): string | null {
  if (!Number.isFinite(paymentMinor) || paymentMinor <= 0) return 'Payment amount must be greater than zero.';
  if (paymentMinor > dueMinor) return 'Payment cannot exceed the remaining balance.';
  return null;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  mobile_payment: 'Mobile payment',
  other: 'Other',
};

export const DERIVED_STATUS_LABELS: Record<DerivedInvoiceStatus, string> = {
  draft: 'Draft',
  unpaid: 'Unpaid',
  partial: 'Partially paid',
  paid: 'Paid',
  overdue: 'Overdue',
};

/* ----------------------------- Timing chips -------------------------------- */

export type InvoiceTimingTone = 'danger' | 'amber' | 'muted';

export interface InvoiceTiming {
  tone: InvoiceTimingTone;
  label: string;
}

/**
 * How the due date sits relative to today, as a compact chip.
 *  - past and unpaid  → "N days overdue" (danger)
 *  - today / ≤ 7 days → "due today" / "due in N days" (amber)
 *  - further out      → "due in N days" (muted)
 */
export function invoiceTimingLabel(dueDate: string, today: string): InvoiceTiming {
  const diff = daysFromToday(dueDate, today);
  if (diff < 0) {
    const late = -diff;
    return { tone: 'danger', label: `${late} ${late === 1 ? 'day' : 'days'} overdue` };
  }
  if (diff === 0) return { tone: 'amber', label: 'due today' };
  if (diff <= 7) return { tone: 'amber', label: `due in ${diff} ${diff === 1 ? 'day' : 'days'}` };
  return { tone: 'muted', label: `due in ${diff} days` };
}
