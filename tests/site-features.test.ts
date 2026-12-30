import { describe, expect, it } from 'vitest';
import { invoiceTimingLabel } from '@/lib/calculations/invoice';
import { buildPaymentReminderText } from '@/lib/calculations/reply';
import { averageDailyOut, daysOfCover, formatRatePerDay } from '@/lib/calculations/stock';
import { compareCustomers, CUSTOMER_SORT_LABELS, customerRowStats } from '@/lib/calculations/customers';
import type { InvoiceWithRelations } from '@/types';

const TODAY = '2026-12-28';

/* ------------------------- invoiceTimingLabel ------------------------------ */

describe('invoiceTimingLabel', () => {
  it('flags past-due invoices as overdue with a danger tone', () => {
    expect(invoiceTimingLabel('2026-12-20', TODAY)).toEqual({ tone: 'danger', label: '8 days overdue' });
    expect(invoiceTimingLabel('2026-12-27', TODAY)).toEqual({ tone: 'danger', label: '1 day overdue' });
  });

  it('marks the due date itself as due today', () => {
    expect(invoiceTimingLabel(TODAY, TODAY)).toEqual({ tone: 'amber', label: 'due today' });
  });

  it('uses amber for anything due within a week', () => {
    expect(invoiceTimingLabel('2026-12-29', TODAY)).toEqual({ tone: 'amber', label: 'due in 1 day' });
    expect(invoiceTimingLabel('2027-01-04', TODAY)).toEqual({ tone: 'amber', label: 'due in 7 days' });
  });

  it('uses muted for dates further out', () => {
    expect(invoiceTimingLabel('2027-01-05', TODAY)).toEqual({ tone: 'muted', label: 'due in 8 days' });
    expect(invoiceTimingLabel('2027-02-26', TODAY).tone).toBe('muted');
  });
});

/* ----------------------- buildPaymentReminderText -------------------------- */

describe('buildPaymentReminderText', () => {
  const base = {
    businessName: 'Nokshi Craft House',
    customerName: 'Rahima Begum',
    invoiceNumber: 'INV-2026-004',
    amountDueMinor: 450000,
    currencyCode: 'BDT' as const,
    dueDateISO: '2026-12-20',
    todayISO: TODAY,
  };

  it('mentions the invoice, the formatted amount and signs off with the business', () => {
    const text = buildPaymentReminderText(base);
    expect(text).toContain('Hi Rahima Begum');
    expect(text).toContain('INV-2026-004');
    expect(text).toContain('৳4,500');
    expect(text).toContain('— Nokshi Craft House');
  });

  it('states how overdue the invoice is when past the due date', () => {
    const text = buildPaymentReminderText(base);
    expect(text).toContain('8 days overdue');
    expect(text).not.toContain('Could you confirm');
  });

  it('stays neutral when the invoice is not yet due', () => {
    const text = buildPaymentReminderText({ ...base, dueDateISO: '2027-01-05' });
    expect(text).toContain('The due date is 5 Jan 2027');
    expect(text).toContain('Could you confirm when we should expect the payment?');
    expect(text).not.toContain('overdue');
  });

  it('falls back to "there" and "Our team" when names are blank', () => {
    const text = buildPaymentReminderText({ ...base, customerName: null, businessName: '  ' });
    expect(text).toContain('Hi there,');
    expect(text).toContain('— Our team');
  });
});

/* ---------------------- averageDailyOut / daysOfCover ----------------------- */

describe('averageDailyOut', () => {
  const mv = (delta: number, createdAt: string) => ({ delta, createdAt });

  it('averages only negative deltas inside the window', () => {
    const out = averageDailyOut(
      [
        mv(-5, '2026-12-10T10:00:00'),
        mv(20, '2026-12-11T10:00:00'), // stock in — ignored
        mv(-1, '2026-12-28T09:00:00'),
      ],
      30,
      TODAY,
    );
    expect(out).toBeCloseTo(6 / 30);
  });

  it('ignores movements outside the trailing window', () => {
    const out = averageDailyOut([mv(-30, '2026-11-20T10:00:00'), mv(-2, '2026-12-27T10:00:00')], 30, TODAY);
    expect(out).toBeCloseTo(2 / 30);
  });

  it('returns null when nothing left the shelf', () => {
    expect(averageDailyOut([mv(10, '2026-12-20T10:00:00')], 30, TODAY)).toBeNull();
    expect(averageDailyOut([], 30, TODAY)).toBeNull();
  });

  it('rejects invalid windows', () => {
    expect(averageDailyOut([mv(-1, '2026-12-20T10:00:00')], 0, TODAY)).toBeNull();
    expect(averageDailyOut([mv(-1, '2026-12-20T10:00:00')], -5, TODAY)).toBeNull();
  });
});

describe('daysOfCover', () => {
  it('floors the projection', () => {
    expect(daysOfCover(10, 3)).toBe(3);
    expect(daysOfCover(9, 0.3)).toBe(30);
  });

  it('returns null without measurable usage or stock', () => {
    expect(daysOfCover(10, null)).toBeNull();
    expect(daysOfCover(10, 0)).toBeNull();
    expect(daysOfCover(0, 2)).toBeNull();
  });
});

describe('formatRatePerDay', () => {
  it('formats one decimal', () => {
    expect(formatRatePerDay(2.54)).toBe('2.5');
    expect(formatRatePerDay(1)).toBe('1.0');
  });
});

/* ------------------------------ customers ---------------------------------- */

function invoice(partial: Partial<InvoiceWithRelations>): InvoiceWithRelations {
  return {
    id: partial.id ?? 'inv',
    workspaceId: 'ws',
    number: 'INV-1',
    customerId: 'c1',
    issueDate: '2026-12-01',
    dueDate: '2026-12-15',
    baseStatus: 'sent',
    discountType: 'none',
    discountValue: 0,
    taxType: 'none',
    taxValue: 0,
    taxLabel: null,
    notes: null,
    items: [{ id: 'i1', workspaceId: 'ws', invoiceId: 'inv', description: 'Item', quantity: 1, unitPrice: 100000, productId: null }],
    payments: [],
    createdAt: '2026-12-01T00:00:00',
    updatedAt: '2026-12-01T00:00:00',
    ...partial,
  } as InvoiceWithRelations;
}

describe('customerRowStats', () => {
  it('excludes drafts from billed and outstanding', () => {
    const stats = customerRowStats(
      [
        invoice({ id: 'a', baseStatus: 'draft', items: [{ id: 'i', workspaceId: 'ws', invoiceId: 'a', description: 'x', quantity: 1, unitPrice: 50000, productId: null }] }),
        invoice({ id: 'b', dueDate: '2027-01-15', items: [{ id: 'i', workspaceId: 'ws', invoiceId: 'b', description: 'x', quantity: 2, unitPrice: 50000, productId: null }] }),
      ],
      TODAY,
    );
    expect(stats.invoiceCount).toBe(2);
    expect(stats.billedMinor).toBe(100000);
    expect(stats.outstandingMinor).toBe(100000);
    expect(stats.overdueMinor).toBe(0);
    expect(stats.lastPurchaseISO).toBe('2026-12-01');
  });

  it('separates overdue money from plain outstanding', () => {
    const stats = customerRowStats(
      [
        invoice({ id: 'a', dueDate: '2026-12-01' }),
        invoice({ id: 'b', dueDate: '2027-01-10', number: 'INV-2', customerId: 'c1' }),
      ],
      TODAY,
    );
    expect(stats.outstandingMinor).toBe(200000);
    expect(stats.overdueMinor).toBe(100000);
  });
});

describe('compareCustomers', () => {
  const row = (name: string, createdAt: string, outstandingMinor: number, invoiceCount = 1) => ({
    name,
    createdAt,
    stats: { invoiceCount, billedMinor: outstandingMinor, outstandingMinor, overdueMinor: 0, lastPurchaseISO: null },
  });

  it('sorts by highest outstanding first, name as tiebreak', () => {
    const a = row('Ashik', '2026-01-01', 500);
    const b = row('Bilkis', '2026-01-02', 900);
    expect(compareCustomers(a, b, 'outstanding')).toBeGreaterThan(0);
    expect(compareCustomers(b, a, 'outstanding')).toBeLessThan(0);
    expect(compareCustomers(row('Ashik', '2026-01-01', 500), row('Bilkis', '2026-01-02', 500), 'outstanding')).toBeLessThan(0);
  });

  it('sorts by invoice count and recency', () => {
    expect(compareCustomers(row('A', '2026-01-01', 0, 1), row('B', '2026-01-01', 0, 3), 'invoices')).toBeGreaterThan(0);
    expect(compareCustomers(row('A', '2026-01-01', 0), row('B', '2026-02-01', 0), 'recent')).toBeGreaterThan(0);
  });

  it('sorts names A→Z', () => {
    expect(compareCustomers(row('Bilkis', '2026-01-01', 0), row('Ashik', '2026-01-01', 0), 'name')).toBeGreaterThan(0);
  });

  it('exposes a stable label map', () => {
    expect(Object.keys(CUSTOMER_SORT_LABELS)).toEqual(['name', 'recent', 'invoices', 'outstanding']);
  });
});
