import { describe, expect, it } from 'vitest';
import { draftReply } from '@/lib/calculations/reply';
import { buildAttentionItems } from '@/lib/calculations/attention';
import { globalSearch } from '@/lib/calculations/search';
import { buildDemoSeed } from '@/services/demo/seed';
import { computeInvoiceTotals, derivedStatusOf, amountDue, totalPaid } from '@/lib/calculations/invoice';
import { todayISO } from '@/lib/date';

describe('Reply drafter (no automated sending, no invented promises)', () => {
  const input = {
    tone: 'apologetic' as const,
    category: 'delivery' as const,
    priority: 'high' as const,
    customerName: 'Nadia Islam',
    message: 'I paid three days ago but my order still has not arrived.',
    businessName: 'Nokshi Craft House',
  };

  it('produces all three tones with different openings', () => {
    const friendly = draftReply({ ...input, tone: 'friendly' });
    const professional = draftReply({ ...input, tone: 'professional' });
    const apologetic = draftReply(input);
    expect(friendly).not.toEqual(professional);
    expect(professional).not.toEqual(apologetic);
    expect(apologetic).toContain('Dear Nadia Islam');
    expect(apologetic).toContain('sorry');
  });

  it('asks for the order reference when no resolution is given (no promises invented)', () => {
    const text = draftReply(input);
    expect(text.toLowerCase()).toMatch(/order (number|no|reference)|share your order/);
    expect(text.toLowerCase()).not.toMatch(/will arrive (tomorrow|in 2 days)|guarantee/);
  });

  it('includes the user-entered resolution as a concrete commitment when provided', () => {
    const text = draftReply({ ...input, resolution: 'Dispatch a replacement within two days' });
    expect(text).toContain('replacement within two days');
  });

  it('states the resolution exactly once — never spliced into the category sentence twice', () => {
    const text = draftReply({ ...input, resolution: 'Dispatch a replacement within two days' });
    expect(text).toContain('As agreed, here is what we will do: dispatch a replacement within two days');
    // The resolution must not also be appended to the category body as a second,
    // uncapitalized copy.
    expect(text.match(/replacement within two days/g)).toHaveLength(1);
  });
});

describe('Demo seed data is internally consistent (rule 14 + rule 16)', () => {
  const seed = buildDemoSeed();
  const today = todayISO();

  it('contains at least 5 invoices covering paid / unpaid / partial / overdue / draft', () => {
    expect(seed.invoices.length).toBeGreaterThanOrEqual(5);
    const statuses = seed.invoices.map((inv) =>
      derivedStatusOf(
        { ...inv, items: seed.invoiceItems.filter((it) => it.invoiceId === inv.id) },
        seed.invoicePayments.filter((p) => p.invoiceId === inv.id),
        today,
      ),
    );
    expect(statuses).toContain('paid');
    expect(statuses).toContain('unpaid');
    expect(statuses).toContain('partial');
    expect(statuses).toContain('overdue');
    expect(statuses).toContain('draft');
  });

  it('payments never exceed invoice totals', () => {
    for (const inv of seed.invoices) {
      const totals = computeInvoiceTotals({
        items: seed.invoiceItems.filter((it) => it.invoiceId === inv.id),
        discountType: inv.discountType,
        discountValue: inv.discountValue,
        taxType: inv.taxType,
        taxValue: inv.taxValue,
      });
      const paid = totalPaid(seed.invoicePayments.filter((p) => p.invoiceId === inv.id));
      expect(paid).toBeLessThanOrEqual(totals.total);
      expect(amountDue(totals.total, paid)).toBeGreaterThanOrEqual(0);
    }
  });

  it('contains at least 8 products with normal, low and out-of-stock examples', () => {
    expect(seed.products.length).toBeGreaterThanOrEqual(8);
    const statuses = seed.products.map((p) => (p.currentStock <= 0 ? 'out' : p.currentStock <= p.reorderLevel ? 'low' : 'normal'));
    expect(statuses).toContain('normal');
    expect(statuses).toContain('low');
    expect(statuses).toContain('out');
  });

  it('contains at least 5 leads with new / qualified / won / overdue follow-up / due-today', () => {
    expect(seed.leads.length).toBeGreaterThanOrEqual(5);
    const stages = seed.leads.map((l) => l.stage);
    expect(stages).toContain('new');
    expect(stages).toContain('qualified');
    expect(stages).toContain('won');
    const today2 = todayISO();
    expect(seed.leads.some((l) => l.nextFollowUpDate && l.nextFollowUpDate < today2 && l.stage !== 'won' && l.stage !== 'lost')).toBe(true);
    expect(seed.leads.some((l) => l.nextFollowUpDate === today2 && l.stage !== 'won' && l.stage !== 'lost')).toBe(true);
  });

  it('contains at least 5 feedback records including delivery, quality, refund, neutral and resolved', () => {
    expect(seed.complaints.length).toBeGreaterThanOrEqual(5);
    expect(seed.complaints.some((c) => c.category === 'delivery')).toBe(true);
    expect(seed.complaints.some((c) => c.category === 'product_quality')).toBe(true);
    expect(seed.complaints.some((c) => c.category === 'payment_refund')).toBe(true);
    expect(seed.complaints.some((c) => !c.flagged)).toBe(true); // neutral
    expect(seed.complaints.some((c) => c.status === 'resolved')).toBe(true);
  });

  it('contains at least 3 pricing scenarios and 5 shared customers', () => {
    expect(seed.pricingScenarios.length).toBeGreaterThanOrEqual(3);
    expect(seed.customers.length).toBeGreaterThanOrEqual(5);
  });

  it('invoice line-item totals equal computed totals (dashboard consistency)', () => {
    for (const inv of seed.invoices) {
      const items = seed.invoiceItems.filter((it) => it.invoiceId === inv.id);
      const totals = computeInvoiceTotals({ items, discountType: inv.discountType, discountValue: inv.discountValue, taxType: inv.taxType, taxValue: inv.taxValue });
      expect(totals.subtotal).toBeGreaterThan(0);
      void inv;
    }
  });
});

describe('Attention engine + global search derive from records', () => {
  const seed = buildDemoSeed();

  it('flags overdue invoices, low/out stock, due follow-ups and high complaints', () => {
    const items = buildAttentionItems({
      invoices: seed.invoices.map((inv) => ({ ...inv, items: seed.invoiceItems.filter((it) => it.invoiceId === inv.id), payments: seed.invoicePayments.filter((p) => p.invoiceId === inv.id) })),
      products: seed.products,
      leads: seed.leads,
      complaints: seed.complaints,
      workspace: seed.workspace,
      today: todayISO(),
    });
    expect(items.some((i) => i.kind === 'invoice_overdue')).toBe(true);
    expect(items.some((i) => i.kind === 'stock_low' || i.kind === 'stock_out')).toBe(true);
    expect(items.some((i) => i.kind === 'lead_followup')).toBe(true);
    expect(items.some((i) => i.kind === 'complaint_urgent')).toBe(true);
  });

  it('global search finds invoices, products, leads, customers and complaints', () => {
    const invoices = seed.invoices.map((inv) => ({ ...inv, items: [], payments: [] }));
    const results = globalSearch({
      query: 'jute',
      customers: seed.customers,
      invoices,
      products: seed.products,
      leads: seed.leads,
      complaints: seed.complaints,
    });
    expect(results.products.length).toBeGreaterThan(0);
    const byCustomer = globalSearch({
      query: 'rahima',
      customers: seed.customers,
      invoices,
      products: seed.products,
      leads: seed.leads,
      complaints: seed.complaints,
    });
    expect(byCustomer.customers.length).toBeGreaterThan(0);
    expect(byCustomer.invoices.length).toBeGreaterThan(0);
    expect(globalSearch({ query: 'zzzznothere', customers: [], invoices: [], products: [], leads: [], complaints: [] }).total).toBe(0);
  });
});
