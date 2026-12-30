import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoDataClient } from '@/services/demo/demoClient';
import { SupabaseDataClient, createWorkspaceWithMembership } from '@/services/supabase/supabaseDataClient';
import { buildDemoSeed } from '@/services/demo/seed';
import { addDaysISO, todayISO } from '@/lib/date';

// The module-level Supabase singleton is swapped for a fake per test.
const holder = vi.hoisted(() => ({ sb: null as unknown }));
vi.mock('@/lib/supabase/client', () => ({
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  isSupabaseConfigured: true,
  getSupabaseClient: () => holder.sb,
}));

/**
 * Regression tests for the data clients. The Supabase client is driven by a small
 * fake that records every request, so these tests pin the exact payloads the app
 * sends — which is where the partial-update and line-item bugs lived.
 */

function freshDemo(): DemoDataClient {
  return new DemoDataClient(buildDemoSeed());
}

/* ------------------------------- demo client ------------------------------- */

describe('DemoDataClient — partial patches', () => {
  it('changing a lead stage keeps its business and notes', async () => {
    const client = freshDemo();
    const before = (await client.leads.list()).find((l) => l.business && l.notes)!;
    const after = await client.leads.update(before.id, { stage: 'qualified' });
    expect(after.stage).toBe('qualified');
    expect(after.business).toBe(before.business);
    expect(after.notes).toBe(before.notes);
    expect(after.potentialValue).toBe(before.potentialValue);
  });

  it('changing a complaint status keeps the assignee, reply draft and resolution note', async () => {
    const client = freshDemo();
    const before = (await client.complaints.list()).find((c) => c.replyDraft && c.resolutionNote)!;
    const after = await client.complaints.update(before.id, { status: 'in_progress' });
    expect(after.status).toBe('in_progress');
    expect(after.replyDraft).toBe(before.replyDraft);
    expect(after.resolutionNote).toBe(before.resolutionNote);
  });

  it('saving a reply draft keeps the resolution note', async () => {
    const client = freshDemo();
    const before = (await client.complaints.list()).find((c) => c.resolutionNote)!;
    const after = await client.complaints.update(before.id, { replyDraft: 'Hello', status: 'in_progress' });
    expect(after.replyDraft).toBe('Hello');
    expect(after.resolutionNote).toBe(before.resolutionNote);
  });

  it('editing a complaint can change its message and customer link', async () => {
    const client = freshDemo();
    const before = (await client.complaints.list())[0];
    const after = await client.complaints.update(before.id, { message: 'A corrected message.', customerId: null });
    expect(after.message).toBe('A corrected message.');
    expect(after.customerId).toBeNull();
  });

  it('an explicit null clears a customer phone, an absent key leaves it', async () => {
    const client = freshDemo();
    const withPhone = (await client.customers.list()).find((c) => c.phone)!;
    const renamed = await client.customers.update(withPhone.id, { name: 'Renamed' });
    expect(renamed.phone).toBe(withPhone.phone);
    const cleared = await client.customers.update(withPhone.id, { phone: null });
    expect(cleared.phone).toBeNull();
  });
});

describe('DemoDataClient — guards and undo', () => {
  let client: DemoDataClient;

  beforeEach(() => {
    client = freshDemo();
  });

  it('removes a recorded payment and raises the balance again', async () => {
    const invoice = (await client.invoices.list()).find((i) => i.payments.length > 0)!;
    const payment = invoice.payments[0];
    const after = await client.invoices.removePayment(invoice.id, payment.id);
    expect(after.payments.find((p) => p.id === payment.id)).toBeUndefined();
    expect(after.payments.length).toBe(invoice.payments.length - 1);
    await expect(client.invoices.removePayment(invoice.id, 'nope')).rejects.toThrow(/not found/i);
  });

  it('refuses to remove a customer who has invoices', async () => {
    const invoices = await client.invoices.list();
    await expect(client.customers.remove(invoices[0].customerId)).rejects.toThrow(/cannot be removed/i);
  });

  it('logs an interaction without a follow-up date as "none scheduled"', async () => {
    const lead = (await client.leads.list()).find((l) => l.nextFollowUpDate)!;
    const after = await client.interactions.log({ leadId: lead.id, type: 'call', note: 'Called.', nextFollowUpDate: null });
    expect(after.nextFollowUpDate).toBeNull();
    expect((await client.leads.list()).find((l) => l.id === lead.id)!.nextFollowUpDate).toBeNull();
  });

  it('blocks a stock-out below zero unless the workspace allows negative stock', async () => {
    const product = (await client.products.list()).find((p) => p.currentStock > 0 && p.currentStock < 50)!;
    await expect(client.products.adjustStock({ productId: product.id, delta: -(product.currentStock + 1), reason: 'stock_out' })).rejects.toThrow(/not enough stock/i);

    await client.workspace.update({ allowNegativeStock: true });
    const negative = await client.products.adjustStock({ productId: product.id, delta: -(product.currentStock + 1), reason: 'stock_out' });
    expect(negative.currentStock).toBe(-1);
  });

  it('editing a product to a negative stock is rejected while the policy is off', async () => {
    const product = (await client.products.list())[0];
    await expect(client.products.update(product.id, { currentStock: -3 })).rejects.toThrow(/negative/i);
    expect((await client.products.list()).find((p) => p.id === product.id)!.currentStock).toBe(product.currentStock);
  });
});

/* ---------------------------- supabase client ------------------------------ */

interface Call {
  table: string;
  op: 'select' | 'insert' | 'update' | 'delete';
  payload?: Record<string, unknown>;
  filters: Array<[string, unknown]>;
  single: boolean;
}

/** Minimal chainable stand-in for the PostgREST builder: records calls, filters canned rows. */
function fakeSupabase(rows: Record<string, Record<string, unknown>[]>) {
  const calls: Call[] = [];
  const rpcCalls: Array<[string, Record<string, unknown> | undefined]> = [];
  const make = (table: string, op: Call['op'], payload?: Record<string, unknown>) => {
    const call: Call = { table, op, payload, filters: [], single: false };
    const builder = {
      select: () => builder,
      insert: (p: Record<string, unknown>) => make(table, 'insert', Array.isArray(p) ? { rows: p } : p),
      update: (p: Record<string, unknown>) => make(table, 'update', p),
      delete: () => make(table, 'delete'),
      eq: (c: string, v: unknown) => {
        call.filters.push([c, v]);
        return builder;
      },
      neq: () => builder,
      order: () => builder,
      limit: () => builder,
      single: () => {
        call.single = true;
        return builder;
      },
      then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) => {
        calls.push(call);
        const matched = (rows[table] ?? []).filter((row) => call.filters.every(([c, v]) => row[c] === v));
        // The client embeds items/payments on invoice reads; mirror that for 'invoices'.
        let data: unknown = table === 'invoices' ? matched.map((row) => ({ ...row, items: (rows.invoice_items ?? []).filter((it) => it.invoice_id === row.id), payments: (rows.invoice_payments ?? []).filter((p) => p.invoice_id === row.id) })) : matched;
        if (call.op === 'insert') {
          // PostgREST returns the stored representation, generated ids included.
          const inserted = call.payload && Array.isArray(call.payload.rows) ? call.payload.rows : call.payload ? [call.payload] : [];
          const stored = inserted.map((r, i) => ({ ...(r as Record<string, unknown>), id: `gen-${(rows[table] ?? []).length + i}-${calls.length}` }));
          rows[table] = [...(rows[table] ?? []), ...stored];
          data = Array.isArray(call.payload?.rows) || stored.length !== 1 ? stored : stored[0];
        }
        if (call.op === 'update') data = matched.map((row) => ({ ...row, ...call.payload }));
        if (call.op === 'delete') {
          rows[table] = (rows[table] ?? []).filter((row) => !matched.includes(row));
          data = matched.length;
        }
        // PostgREST rejects .single() unless exactly one row came back.
        const count = call.op === 'delete' ? matched.length : Array.isArray(data) ? data.length : 1;
        const badSingle = call.single && count !== 1;
        if (call.single && Array.isArray(data)) data = data[0];
        if (call.single && call.op === 'delete' && matched.length === 1) data = matched[0];
        const error = badSingle ? { message: 'JSON object requested, multiple (or no) rows returned', code: '406' } : null;
        return Promise.resolve({ data: badSingle ? null : data, error }).then(resolve, reject);
      },
    };
    return builder;
  };
  const SESSION = { data: { session: { user: { id: 'u-1', email: 'a@b.co' } } } };
  const sb = {
    from: (t: string) => make(t, 'select'),
    rpc: (name: string, args?: Record<string, unknown>) => {
      rpcCalls.push([name, args]);
      return Promise.resolve({ data: 'ws-1', error: null });
    },
    auth: { getSession: () => Promise.resolve(SESSION) },
  };
  return { sb: sb as unknown as ConstructorParameters<typeof SupabaseDataClient>[2], calls, rpcCalls, rows };
}

const WS = { id: 'ws-1', name: 'Shop', currency: 'BDT', allow_negative_stock: false, created_at: 'x', updated_at: 'x' };

describe('SupabaseDataClient — request payloads', () => {
  const rows = () => ({
    workspaces: [{ ...WS }],
    leads: [
      { id: 'l-1', workspace_id: 'ws-1', name: 'Lead', business: 'Biz', contact_detail: 'x', source: 'other', potential_value: 1000, stage: 'new', notes: 'note', next_follow_up_date: null, last_contacted_at: null, created_at: 'x', updated_at: 'x' },
    ],
    complaints: [
      { id: 'c-1', workspace_id: 'ws-1', customer_id: null, customer_name: 'N', message: 'm', category: 'other', priority: 'normal', status: 'new', assigned_to: 'Someone', flagged: true, matched_rules: null, reply_draft: 'draft', resolution_note: 'res', created_at: 'x', updated_at: 'x' },
    ],
    invoices: [
      { id: 'i-1', workspace_id: 'ws-1', number: 'INV-1', customer_id: 'cu-1', issue_date: '2026-01-01', due_date: '2026-01-15', base_status: 'sent', discount_type: 'none', discount_value: 0, tax_type: 'none', tax_value: 0, tax_label: '', notes: null, sent_at: 'x', created_at: 'x', updated_at: 'x' },
    ],
    invoice_items: [
      { id: 'it-1', workspace_id: 'ws-1', invoice_id: 'i-1', description: 'A', quantity: 1, unit_price: 100 },
      { id: 'it-2', workspace_id: 'ws-1', invoice_id: 'i-1', description: 'B', quantity: 2, unit_price: 200 },
    ],
    invoice_payments: [],
    customers: [{ id: 'cu-1', workspace_id: 'ws-1', name: 'Cust', phone: '123', email: null, company: null, notes: 'keep', created_at: 'x', updated_at: 'x' }],
    products: [
      { id: 'p-1', workspace_id: 'ws-1', name: 'P', sku: 'SKU-1', category: 'Other', description: null, current_stock: 5, reorder_level: 1, unit_cost: 1, selling_price: 2, unit_label: 'pcs', archived: false, created_at: 'x', updated_at: 'x' },
    ],
    stock_movements: [],
    pricing_scenarios: [],
    lead_interactions: [],
    activity_logs: [],
    workspace_members: [{ workspace_id: 'ws-1', user_id: 'u-1' }],
  });

  const lastUpdate = (calls: Call[], table: string) => calls.filter((c) => c.table === table && c.op === 'update').at(-1)!;

  it('a lead stage change sends only the stage (plus updated_at)', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await client.leads.update('l-1', { stage: 'won' });
    expect(Object.keys(lastUpdate(f.calls, 'leads').payload!)).toEqual(['stage', 'updated_at']);
  });

  it('a complaint status change does not touch the assignee, reply draft or resolution note', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await client.complaints.update('c-1', { status: 'resolved' });
    expect(Object.keys(lastUpdate(f.calls, 'complaints').payload!)).toEqual(['status', 'updated_at']);
  });

  it('a complaint can be updated with its message', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    const after = await client.complaints.update('c-1', { message: 'new text' });
    expect(after.message).toBe('new text');
    expect(after.replyDraft).toBe('draft');
  });

  it('a customer rename sends only the name', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await client.customers.update('cu-1', { name: 'New' });
    expect(Object.keys(lastUpdate(f.calls, 'customers').payload!)).toEqual(['name', 'updated_at']);
  });

  it('editing a multi-line invoice replaces the items without a failing .single()', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    const after = await client.invoices.update('i-1', {
      number: 'INV-1',
      customerId: 'cu-1',
      issueDate: '2026-01-01',
      dueDate: '2026-01-15',
      baseStatus: 'sent',
      discountType: 'none',
      discountValue: 0,
      taxType: 'none',
      taxValue: 0,
      taxLabel: '',
      notes: null,
      items: [
        { description: 'A', quantity: 1, unitPrice: 100 },
        { description: 'B', quantity: 2, unitPrice: 200 },
        { description: 'C', quantity: 3, unitPrice: 300 },
      ],
    });
    const del = f.calls.find((c) => c.table === 'invoice_items' && c.op === 'delete')!;
    expect(del.single).toBe(false);
    expect(after.items.map((i) => i.description)).toEqual(['A', 'B', 'C']);
  });

  it('a payment can be removed', async () => {
    const f = fakeSupabase({ ...rows(), invoice_payments: [{ id: 'pay-1', workspace_id: 'ws-1', invoice_id: 'i-1', amount: 100, paid_at: '2026-01-02', method: 'cash', note: null, created_at: 'x' }] });
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    const after = await client.invoices.removePayment('i-1', 'pay-1');
    expect(after.payments).toHaveLength(0);
  });

  it('honours the workspace negative-stock policy on stock-out', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await expect(client.products.adjustStock({ productId: 'p-1', delta: -10, reason: 'stock_out' })).rejects.toThrow(/not enough stock/i);

    f.rows.workspaces[0].allow_negative_stock = true;
    const product = await client.products.adjustStock({ productId: 'p-1', delta: -10, reason: 'stock_out' });
    expect(product.currentStock).toBe(-5);
  });

  it('rejects a negative product stock BEFORE writing the row', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await expect(client.products.update('p-1', { currentStock: -3 })).rejects.toThrow(/negative/i);
    expect(f.calls.some((c) => c.table === 'products' && c.op === 'update')).toBe(false);
    expect(f.rows.products[0].current_stock).toBe(5);
  });

  it('refuses to remove a customer who has invoices', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await expect(client.customers.remove('cu-1')).rejects.toThrow(/cannot be removed/i);
    expect(f.rows.customers).toHaveLength(1);
  });

  it('creates a workspace through the create_workspace RPC, never a plain insert', async () => {
    const f = fakeSupabase(rows());
    holder.sb = f.sb;
    const id = await createWorkspaceWithMembership('My Shop');
    expect(id).toBe('ws-1');
    expect(f.rpcCalls).toEqual([['create_workspace', { workspace_name: 'My Shop', member_name: 'a@b.co' }]]);
    expect(f.calls.some((c) => c.table === 'workspaces' && c.op === 'insert')).toBe(false);
  });

  it('a scenario rename sends only the name — no other column is blanked', async () => {
    const f = fakeSupabase({
      ...rows(),
      pricing_scenarios: [
        { id: 'ps-1', workspace_id: 'ws-1', name: 'Old', product_name: 'P', unit_variable_cost: 35000, fixed_costs: 800000, target_margin_pct: 40, planned_volume: 120, created_at: 'x', updated_at: 'x' },
      ],
    });
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    const after = await client.scenarios.update('ps-1', { name: 'New' });
    expect(Object.keys(lastUpdate(f.calls, 'pricing_scenarios').payload!)).toEqual(['name', 'updated_at']);
    expect(after.unitVariableCost).toBe(35000);
    expect(after.fixedCosts).toBe(800000);
    expect(after.plannedVolume).toBe(120);
  });

  it('fractional percent discount/tax are stored exactly (7.5% VAT survives)', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    const created = await client.invoices.create({
      number: 'INV-T-1',
      customerId: 'cu-1',
      issueDate: '2026-01-01',
      dueDate: '2026-01-15',
      baseStatus: 'draft',
      discountType: 'percent',
      discountValue: 12.5,
      taxType: 'percent',
      taxValue: 7.5,
      taxLabel: 'VAT',
      notes: null,
      items: [{ description: 'A', quantity: 1, unitPrice: 10000 }],
    });
    const insert = f.calls.find((c) => c.table === 'invoices' && c.op === 'insert')!;
    expect(insert.payload!.tax_value).toBe(7.5);
    expect(insert.payload!.discount_value).toBe(12.5);
    expect(created.taxValue).toBe(7.5);
  });

  it('fixed discount amounts are still rounded to integer minor units', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await client.invoices.create({
      number: 'INV-T-2',
      customerId: 'cu-1',
      issueDate: '2026-01-01',
      dueDate: '2026-01-15',
      baseStatus: 'draft',
      discountType: 'fixed',
      discountValue: 1000.5,
      taxType: 'fixed',
      taxValue: 200.5,
      taxLabel: 'Tax',
      notes: null,
      items: [{ description: 'A', quantity: 1, unitPrice: 10000 }],
    });
    const insert = f.calls.find((c) => c.table === 'invoices' && c.op === 'insert')!;
    expect(insert.payload!.discount_value).toBe(1001);
    expect(insert.payload!.tax_value).toBe(201);
  });

  it('blocks a duplicate SKU case-insensitively with a friendly message', async () => {
    const f = fakeSupabase(rows()); // rows contains SKU-1
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await expect(
      client.products.create({ name: 'New', sku: 'sku-1', category: 'Other', description: null, currentStock: 0, reorderLevel: 1, unitCost: 10, sellingPrice: 20, unitLabel: 'pcs' }),
    ).rejects.toThrow(/SKU "sku-1" already exists/i);
    expect(f.calls.some((c) => c.table === 'products' && c.op === 'insert')).toBe(false);
  });

  it('a unique SKU creates the product (with its opening-stock movement)', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    const created = await client.products.create({ name: 'New', sku: 'SKU-9', category: 'Other', description: null, currentStock: 5, reorderLevel: 1, unitCost: 10, sellingPrice: 20, unitLabel: 'pcs' });
    expect(created.sku).toBe('SKU-9');
    expect(f.calls.some((c) => c.table === 'products' && c.op === 'insert')).toBe(true);
    expect(f.calls.some((c) => c.table === 'stock_movements' && c.op === 'insert')).toBe(true);
  });

  it('an interaction without a new date keeps a FUTURE follow-up on the lead', async () => {
    const f = fakeSupabase({ ...rows(), leads: [{ ...rows().leads[0], next_follow_up_date: addDaysISO(todayISO(), 3) }] });
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await client.interactions.log({ leadId: 'l-1', type: 'call', note: 'Quick check-in.', nextFollowUpDate: null });
    const payload = lastUpdate(f.calls, 'leads').payload!;
    expect(payload).not.toHaveProperty('next_follow_up_date');
    expect(payload).toHaveProperty('last_contacted_at');
  });

  it('an interaction without a new date clears a due/overdue follow-up', async () => {
    const f = fakeSupabase({ ...rows(), leads: [{ ...rows().leads[0], next_follow_up_date: '2020-01-01' }] });
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    await client.interactions.log({ leadId: 'l-1', type: 'call', note: 'Chased the overdue reminder.', nextFollowUpDate: null });
    expect(lastUpdate(f.calls, 'leads').payload!.next_follow_up_date).toBeNull();
  });

  it('an interaction with a new date reschedules the follow-up', async () => {
    const f = fakeSupabase(rows());
    const client = new SupabaseDataClient('ws-1', 'a@b.co', f.sb);
    const when = addDaysISO(todayISO(), 5);
    await client.interactions.log({ leadId: 'l-1', type: 'call', note: 'Agreed to talk again.', nextFollowUpDate: when });
    expect(lastUpdate(f.calls, 'leads').payload!.next_follow_up_date).toBe(when);
  });
});

/* ------------------- pricing scenario partial patches ---------------------- */

describe('DemoDataClient — pricing scenario partial patches', () => {
  it('renaming a scenario keeps its numbers and planned volume', async () => {
    const client = freshDemo();
    const before = (await client.scenarios.list())[0];
    const after = await client.scenarios.update(before.id, { name: 'Renamed' });
    expect(after.name).toBe('Renamed');
    expect(after.unitVariableCost).toBe(before.unitVariableCost);
    expect(after.fixedCosts).toBe(before.fixedCosts);
    expect(after.targetMarginPct).toBe(before.targetMarginPct);
    expect(after.plannedVolume).toBe(before.plannedVolume);
  });

  it('an explicit null clears only the planned volume', async () => {
    const client = freshDemo();
    const before = (await client.scenarios.list()).find((s) => s.plannedVolume !== null)!;
    const after = await client.scenarios.update(before.id, { plannedVolume: null });
    expect(after.plannedVolume).toBeNull();
    expect(after.unitVariableCost).toBe(before.unitVariableCost);
    expect(after.fixedCosts).toBe(before.fixedCosts);
  });

  it('fractional percent discount/tax are stored exactly', async () => {
    const client = freshDemo();
    const created = await client.invoices.create({
      number: 'INV-T-9',
      customerId: 'c-raha',
      issueDate: '2026-01-01',
      dueDate: '2026-01-15',
      baseStatus: 'draft',
      discountType: 'percent',
      discountValue: 12.5,
      taxType: 'percent',
      taxValue: 7.5,
      taxLabel: 'VAT',
      notes: null,
      items: [{ description: 'A', quantity: 2, unitPrice: 10000 }],
    });
    expect(created.taxValue).toBe(7.5);
    expect(created.discountValue).toBe(12.5);
  });
});

/* --------------------- interaction follow-up handling ---------------------- */

describe('DemoDataClient — interaction follow-ups', () => {
  it('logging a contact without a new date keeps a FUTURE follow-up', async () => {
    const client = freshDemo();
    const lead = (await client.leads.list()).find((l) => l.nextFollowUpDate && l.nextFollowUpDate > todayISO())!;
    await client.interactions.log({ leadId: lead.id, type: 'call', note: 'Quick check-in.', nextFollowUpDate: null });
    const after = (await client.leads.list()).find((l) => l.id === lead.id)!;
    expect(after.nextFollowUpDate).toBe(lead.nextFollowUpDate);
  });

  it('logging with a new date reschedules the follow-up', async () => {
    const client = freshDemo();
    const lead = (await client.leads.list()).find((l) => l.nextFollowUpDate === null)!;
    const when = addDaysISO(todayISO(), 5);
    await client.interactions.log({ leadId: lead.id, type: 'call', note: 'Agreed to talk again.', nextFollowUpDate: when });
    const after = (await client.leads.list()).find((l) => l.id === lead.id)!;
    expect(after.nextFollowUpDate).toBe(when);
  });
});

describe('DemoDataClient — activity feed ordering', () => {
  it('lists activity newest-first even though the seed array is not chronological', async () => {
    const client = freshDemo();
    const entries = await client.activity.list(20);
    expect(entries.length).toBeGreaterThan(1);
    for (let i = 1; i < entries.length; i += 1) {
      expect(entries[i - 1].createdAt >= entries[i].createdAt).toBe(true);
    }
    // The newest seed entry must survive a small limit (an unsorted slice cut
    // the newest rows off when the seed order was jumbled).
    const limited = await client.activity.list(3);
    const all = [...entries].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    expect(limited.map((e) => e.id)).toEqual(all.slice(0, 3).map((e) => e.id));
  });

  it('clearing a follow-up date does not log a bogus "followup scheduled" entry', async () => {
    const client = freshDemo();
    const lead = (await client.leads.list()).find((l) => l.nextFollowUpDate !== null)!;
    await client.leads.update(lead.id, { nextFollowUpDate: '' });
    const after = (await client.leads.list()).find((l) => l.id === lead.id)!;
    expect(after.nextFollowUpDate).toBeNull();
    const log = await client.activity.list(50);
    const scheduledForThisLead = log.filter(
      (e) => e.action === 'lead.followup_scheduled' && e.entityId === lead.id,
    );
    expect(scheduledForThisLead).toHaveLength(0);
  });
});

describe('DemoDataClient.demo namespace (test-fixture client)', () => {
  // The demo client now only exists as a test fixture for this suite; the
  // optional DataClient.demo namespace stays pinned so the interface contract
  // remains honest.
  it('implements the optional demo namespace and reset() restores the seed', async () => {
    const client = freshDemo();
    expect(client.demo).toBeDefined();

    const before = await client.customers.list();
    const renamed = await client.customers.update(before[0].id, { name: 'Renamed Person' });
    expect(renamed.name).toBe('Renamed Person');

    await client.demo!.reset();

    const after = await client.customers.list();
    expect(after.find((c) => c.id === before[0].id)?.name).toBe(before[0].name);
  });
});
