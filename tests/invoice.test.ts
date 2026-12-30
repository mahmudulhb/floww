import { describe, expect, it } from 'vitest';
import { computeInvoiceTotals, totalPaid, amountDue, deriveInvoiceStatus, nextInvoiceNumber, validatePaymentAmount } from '@/lib/calculations/invoice';

describe('Money & invoice totals (problem 1: cash flow)', () => {
  it('computes subtotal from quantity × unit price', () => {
    const totals = computeInvoiceTotals({
      items: [
        { quantity: 20, unitPrice: 35000 }, // 20 × ৳350
        { quantity: 10, unitPrice: 42000 }, // 10 × ৳420
      ],
      discountType: 'none',
      discountValue: 0,
      taxType: 'none',
      taxValue: 0,
    });
    expect(totals.subtotal).toBe(20 * 35000 + 10 * 42000); // ৳11,200
    expect(totals.total).toBe(1120000);
  });

  it('applies percent discount before tax', () => {
    const totals = computeInvoiceTotals({
      items: [{ quantity: 1, unitPrice: 10000 }],
      discountType: 'percent',
      discountValue: 10,
      taxType: 'percent',
      taxValue: 7.5,
    });
    expect(totals.subtotal).toBe(10000);
    expect(totals.discount).toBe(1000);
    expect(totals.tax).toBe(Math.round(9000 * 0.075));
    expect(totals.total).toBe(9000 + Math.round(9000 * 0.075));
  });

  it('caps a fixed discount at the subtotal (never negative total)', () => {
    const totals = computeInvoiceTotals({
      items: [{ quantity: 2, unitPrice: 15000 }],
      discountType: 'fixed',
      discountValue: 9999999,
      taxType: 'none',
      taxValue: 0,
    });
    expect(totals.discount).toBe(30000);
    expect(totals.total).toBe(0);
  });

  it('fractional quantities round to whole minor units', () => {
    const totals = computeInvoiceTotals({
      items: [{ quantity: 1.5, unitPrice: 33333 }],
      discountType: 'none',
      discountValue: 0,
      taxType: 'none',
      taxValue: 0,
    });
    expect(totals.total).toBe(Math.round(1.5 * 33333));
    expect(Number.isInteger(totals.total)).toBe(true);
  });

  it('amountDue = total − paid, floored at zero', () => {
    expect(amountDue(50000, 30000)).toBe(20000);
    expect(amountDue(50000, 60000)).toBe(0);
    expect(totalPaid([{ amount: 200 }, { amount: 300 }])).toBe(500);
  });

  it('rejects payments exceeding the balance or ≤ 0', () => {
    expect(validatePaymentAmount(20000, 20000)).toBeNull();
    expect(validatePaymentAmount(20001, 20000)).toMatch(/exceed/i);
    expect(validatePaymentAmount(0, 20000)).toMatch(/greater than zero/i);
  });
});

describe('Invoice status derivation', () => {
  const base = { baseStatus: 'sent' as const, total: 50000 };

  it('draft never becomes overdue', () => {
    const status = deriveInvoiceStatus({ ...base, baseStatus: 'draft', paid: 0, dueDate: '2020-01-01', today: '2030-12-31', paymentCount: 0 });
    expect(status).toBe('draft');
  });

  it('a fully paid invoice is never overdue, even far past due date', () => {
    const status = deriveInvoiceStatus({ ...base, paid: 50000, dueDate: '2020-01-01', today: '2030-12-31', paymentCount: 1 });
    expect(status).toBe('paid');
  });

  it('overpaid invoice is paid', () => {
    const status = deriveInvoiceStatus({ ...base, paid: 60000, dueDate: '2030-01-01', today: '2026-01-01', paymentCount: 1 });
    expect(status).toBe('paid');
  });

  it('past due date + positive balance = overdue (derived, not typed)', () => {
    const status = deriveInvoiceStatus({ ...base, paid: 0, dueDate: '2026-01-01', today: '2026-01-15', paymentCount: 0 });
    expect(status).toBe('overdue');
  });

  it('partial payment before due date = partially paid', () => {
    const status = deriveInvoiceStatus({ ...base, paid: 10000, dueDate: '2026-06-01', today: '2026-05-01', paymentCount: 1 });
    expect(status).toBe('partial');
  });

  it('sent + no payments + not past due = unpaid', () => {
    const status = deriveInvoiceStatus({ ...base, paid: 0, dueDate: '2026-06-01', today: '2026-05-01', paymentCount: 0 });
    expect(status).toBe('unpaid');
  });

  it('due today is NOT overdue (strictly-before rule)', () => {
    const status = deriveInvoiceStatus({ ...base, paid: 0, dueDate: '2026-05-01', today: '2026-05-01', paymentCount: 0 });
    expect(status).toBe('unpaid');
  });
});

describe('invoice numbers', () => {
  it('increments the highest number within the year prefix', () => {
    expect(nextInvoiceNumber([{ number: 'INV-2026-001' }, { number: 'INV-2026-014' }, { number: 'INV-2025-099' }], 2026)).toBe('INV-2026-015');
    expect(nextInvoiceNumber([], 2026)).toBe('INV-2026-001');
  });
});
