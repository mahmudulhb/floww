import { describe, expect, it } from 'vitest';
import {
  attentionKey,
  buildAttentionItems,
  isMarkedDone,
  isSnoozedUntil,
  pruneSnoozeMap,
  splitAttentionBySeverity,
  type AttentionGroup,
  type AttentionItem,
} from '@/lib/calculations/attention';
import { buildDemoSeed } from '@/services/demo/seed';
import { addDaysISO, todayISO } from '@/lib/date';

describe('Attention engine: groups, time labels and stable keys', () => {
  const seed = buildDemoSeed();
  const today = todayISO();
  const items = buildAttentionItems({
    invoices: seed.invoices.map((inv) => ({ ...inv, items: seed.invoiceItems.filter((it) => it.invoiceId === inv.id), payments: seed.invoicePayments.filter((p) => p.invoiceId === inv.id) })),
    products: seed.products,
    leads: seed.leads,
    complaints: seed.complaints,
    workspace: seed.workspace,
    today,
  });

  it('assigns every item a valid group, time label and tone', () => {
    const groups: AttentionGroup[] = ['money', 'stock', 'sales', 'customers'];
    for (const item of items) {
      expect(groups).toContain(item.group);
      expect(item.timeLabel.length).toBeGreaterThan(0);
      expect(['danger', 'amber', 'info', 'violet']).toContain(item.timeTone);
    }
  });

  it('routes kinds to the right group', () => {
    const get = (kind: string) => items.find((i) => i.kind === kind);
    expect(get('invoice_overdue')?.group).toBe('money');
    expect(get('stock_out')?.group ?? get('stock_low')?.group).toBe('stock');
    expect(get('lead_followup')?.group).toBe('sales');
    expect(get('complaint_urgent')?.group).toBe('customers');
  });

  it('gives overdue invoices a "days overdue" time label', () => {
    const overdue = items.find((i) => i.kind === 'invoice_overdue');
    expect(overdue).toBeDefined();
    expect(overdue!.timeLabel).toMatch(/overdue/);
    expect(overdue!.timeTone).toBe('danger');
  });

  it('produces stable, unique keys per notification', () => {
    const keys = items.map(attentionKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/:/);
  });
});

describe('Snooze map helpers (pure, record-free dismissal)', () => {
  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);
  const yesterday = addDaysISO(today, -1);
  const key = 'invoice_overdue:inv-1';

  it('hides items snoozed until today or later', () => {
    expect(isSnoozedUntil({ [key]: tomorrow }, key, today)).toBe(true);
    expect(isSnoozedUntil({ [key]: today }, key, today)).toBe(true);
    expect(isSnoozedUntil({ [key]: yesterday }, key, today)).toBe(false);
    expect(isSnoozedUntil({}, key, today)).toBe(false);
  });

  it('prunes expired entries and keeps future ones', () => {
    const pruned = pruneSnoozeMap({ [key]: yesterday, 'stock_low:p-2': tomorrow }, today);
    expect(Object.keys(pruned)).toEqual(['stock_low:p-2']);
  });

  it('a snoozed date of tomorrow stops hiding the next day', () => {
    expect(isSnoozedUntil({ [key]: tomorrow }, key, tomorrow)).toBe(true);
    expect(isSnoozedUntil({ [key]: tomorrow }, key, addDaysISO(tomorrow, 1))).toBe(false);
  });
});

describe('splitAttentionBySeverity (notifications page sections)', () => {
  it('puts overdue invoices and stock-outs in critical, the rest in attention', () => {
    const seed = buildDemoSeed();
    const today = todayISO();
    const items = buildAttentionItems({
      invoices: seed.invoices.map((inv) => ({ ...inv, items: seed.invoiceItems.filter((it) => it.invoiceId === inv.id), payments: seed.invoicePayments.filter((p) => p.invoiceId === inv.id) })),
      products: seed.products,
      leads: seed.leads,
      complaints: seed.complaints,
      workspace: seed.workspace,
      today,
    });
    const { critical, attention } = splitAttentionBySeverity(items);
    expect(critical.length).toBeGreaterThan(0);
    for (const item of critical) {
      expect(item.severity).toBeLessThanOrEqual(1);
      expect(['invoice_overdue', 'stock_out']).toContain(item.kind);
    }
    for (const item of attention) {
      expect(item.severity).toBeGreaterThan(1);
    }
    expect(critical.length + attention.length).toBe(items.length);
  });

  it('keeps input order inside each section', () => {
    const ordered: AttentionItem[] = [
      { kind: 'invoice_overdue', severity: 0, title: 'a', detail: '', route: '/', actionLabel: '', entityId: '1', searchParam: '', group: 'money', timeLabel: '', timeTone: 'danger', signature: 'due:100' },
      { kind: 'stock_out', severity: 1, title: 'b', detail: '', route: '/', actionLabel: '', entityId: '2', searchParam: '', group: 'stock', timeLabel: '', timeTone: 'danger', signature: 'stock:0' },
      { kind: 'stock_low', severity: 2, title: 'c', detail: '', route: '/', actionLabel: '', entityId: '3', searchParam: '', group: 'stock', timeLabel: '', timeTone: 'amber', signature: 'stock:5' },
      { kind: 'lead_followup', severity: 3, title: 'd', detail: '', route: '/', actionLabel: '', entityId: '4', searchParam: '', group: 'sales', timeLabel: '', timeTone: 'info', signature: 'fup:2026-01-01|' },
    ];
    const { critical, attention } = splitAttentionBySeverity(ordered);
    expect(critical.map((i) => i.title)).toEqual(['a', 'b']);
    expect(attention.map((i) => i.title)).toEqual(['c', 'd']);
  });

  it('returns empty sections for an empty list', () => {
    expect(splitAttentionBySeverity([])).toEqual({ critical: [], attention: [] });
  });
});

describe('Done dismissals: signatures & isMarkedDone', () => {
  const seed = buildDemoSeed();
  const today = todayISO();

  function itemsFromSeed(extraPaymentFor?: { invoiceId: string; amount: number }) {
    return buildAttentionItems({
      invoices: seed.invoices.map((inv) => ({
        ...inv,
        items: seed.invoiceItems.filter((it) => it.invoiceId === inv.id),
        payments: seed.invoicePayments
          .filter((p) => p.invoiceId === inv.id)
          .concat(
            extraPaymentFor && extraPaymentFor.invoiceId === inv.id
              ? [{ ...seed.invoicePayments[0], id: 'extra-pay', amount: extraPaymentFor.amount }]
              : [],
          ),
      })),
      products: seed.products,
      leads: seed.leads,
      complaints: seed.complaints,
      workspace: seed.workspace,
      today,
    });
  }

  it('gives every item a non-empty, stable signature', () => {
    const a = itemsFromSeed();
    const b = itemsFromSeed();
    const byKey = new Map(a.map((i) => [attentionKey(i), i.signature]));
    expect(byKey.size).toBe(a.length);
    for (const item of b) {
      expect(item.signature.length).toBeGreaterThan(0);
      expect(item.signature).toBe(byKey.get(attentionKey(item)));
    }
  });

  it('a changed balance produces a new signature — a done item alerts again', () => {
    const overdue = itemsFromSeed().find((i) => i.kind === 'invoice_overdue')!;
    expect(overdue).toBeDefined();
    // Partially pay the overdue invoice: still overdue, but a new state.
    const afterPayment = itemsFromSeed({ invoiceId: overdue.entityId, amount: 100_000 }).find(
      (i) => i.kind === 'invoice_overdue' && i.entityId === overdue.entityId,
    )!;
    expect(afterPayment).toBeDefined();
    expect(afterPayment.signature).not.toBe(overdue.signature);
    // So "done" on the old state no longer hides the new state:
    expect(isMarkedDone({ [attentionKey(overdue)]: overdue.signature }, overdue)).toBe(true);
    expect(isMarkedDone({ [attentionKey(overdue)]: overdue.signature }, afterPayment)).toBe(false);
  });

  it('isMarkedDone matches only the exact dismissed signature', () => {
    const item = { kind: 'stock_low' as const, entityId: 'p-1', signature: 'stock:8' };
    expect(isMarkedDone({ 'stock_low:p-1': 'stock:8' }, item)).toBe(true);
    expect(isMarkedDone({ 'stock_low:p-1': 'stock:5' }, item)).toBe(false); // stock changed since
    expect(isMarkedDone({}, item)).toBe(false);
    expect(isMarkedDone({ 'stock_out:p-1': 'stock:8' }, item)).toBe(false); // different kind
  });
});
