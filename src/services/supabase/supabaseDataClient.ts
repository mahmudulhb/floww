import type {
  ActivityInput,
  ComplaintInput,
  ComplaintPatch,
  CustomerInput,
  DataClient,
  InvoiceInput,
  InvoiceWithRelations,
  LeadInteractionInput,
  LeadInput,
  PaymentInput,
  PricingScenarioInput,
  ProductInput,
  StockAdjustmentInput,
  UUID,
  Workspace,
} from '@/types';
import { getSupabaseClient } from '@/lib/supabase/client';
import { todayISO } from '@/lib/date';
import { computeInvoiceTotals } from '@/lib/calculations/invoice';
import { invoiceStockDeltas, validateInvoiceStock, validateStockAdjustment, type ProductLine } from '@/lib/calculations/stock';
import { LEAD_STAGE_LABELS } from '@/lib/calculations/leads';
import {
  mapActivityLog,
  mapComplaint,
  mapCustomer,
  mapInvoice,
  mapInvoiceItem,
  mapInvoicePayment,
  mapLead,
  mapLeadInteraction,
  mapPricingScenario,
  mapProduct,
  mapStockMovement,
  mapWorkspace,
} from './mappers';

/**
 * Supabase-backed DataClient.
 *
 * All queries go through PostgREST with RLS policies (see supabase/migrations) so a
 * user can only touch rows of workspaces they belong to. The workspace id is never
 * trusted blindly from the client: membership is enforced server-side by policies.
 */

type SB = ReturnType<typeof getSupabaseClient>;

export class SupabaseError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

function unwrap(result: { data: unknown; error: { message: string; code?: string } | null }): unknown {
  if (result.error) throw new SupabaseError(result.error.message, result.error.code);
  if (result.data === null || result.data === undefined) throw new SupabaseError('No data returned.');
  return result.data;
}

function asRow(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

function asRows(value: unknown): Record<string, unknown>[] {
  return value as Record<string, unknown>[];
}

/** Throw when a write returned an error (for writes whose payload we do not need back). */
function checkError(result: { error: { message: string; code?: string } | null }): void {
  if (result.error) throw new SupabaseError(result.error.message, result.error.code);
}

/**
 * Keep only the keys the caller actually supplied. A partial patch (`{ stage }`)
 * must never blank every other column, so undefined keys are dropped before the
 * request is built — the same merge semantics the demo client has.
 */
function defined<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export class SupabaseDataClient implements DataClient {
  readonly mode = 'supabase' as const;
  private sb: SB;
  private workspaceId: UUID;
  private actorName: string;

  constructor(workspaceId: UUID, actorName: string, sb?: SB) {
    this.workspaceId = workspaceId;
    this.actorName = actorName;
    this.sb = sb ?? getSupabaseClient();
  }

  private log(input: Omit<ActivityInput, 'actor'>): void {
    // Fire-and-forget: activity logging must never break the user's action.
    void this.sb
      .from('activity_logs')
      .insert({ workspace_id: this.workspaceId, actor: this.actorName, action: input.action, entity_type: input.entityType, entity_id: input.entityId ?? null, summary: input.summary })
      .then();
  }

  private async fetchInvoice(id: UUID): Promise<InvoiceWithRelations> {
    const row = unwrap(
      await this.sb.from('invoices').select('*, items:invoice_items(*), payments:invoice_payments(*)').eq('id', id).single(),
    );
    return this.relateInvoice(asRow(row));
  }

  /**
   * Case-insensitive SKU uniqueness pre-check — mirrors the DB's
   * uniq_products_workspace_sku_lower index, but with a friendly message
   * instead of a raw unique-violation error.
   */
  private async assertSkuAvailable(sku: string, exceptId?: UUID): Promise<void> {
    const rows = asRows(unwrap(await this.sb.from('products').select('id,sku,name')));
    const clash = rows.find((r) => String(r.sku).toLowerCase() === sku.toLowerCase() && String(r.id) !== exceptId);
    if (clash) throw new SupabaseError(`SKU "${sku}" already exists (${String(clash.name)}).`);
  }

  private relateInvoice(row: unknown): InvoiceWithRelations {
    const obj = asRow(row);
    const items = Array.isArray(obj.items) ? asRows(obj.items).map(mapInvoiceItem) : [];
    const payments = Array.isArray(obj.payments) ? asRows(obj.payments).map(mapInvoicePayment) : [];
    payments.sort((a, b) => (a.paidAt < b.paidAt ? -1 : 1));
    return { ...mapInvoice(obj), items, payments };
  }

  /** Only product-linked lines touch stock; free-text items are ignored. */
  private static productLines(items: ReadonlyArray<{ productId?: UUID | null; quantity: number }>): ProductLine[] {
    return items
      .filter((it) => it.productId)
      .map((it) => ({ productId: it.productId as UUID, quantity: it.quantity }));
  }

  /**
   * Refuse to send an invoice whose product lines would push stock below zero
   * (unless the workspace allows negative stock). `committed` is what a sent
   * invoice being edited has ALREADY deducted — only the net change must fit.
   */
  private async assertSaleStockFits(
    invoiceNumber: string,
    lines: ReadonlyArray<ProductLine>,
    committed: ReadonlyArray<ProductLine>,
  ): Promise<void> {
    if (lines.length === 0) return;
    const ws = await this.workspace.get();
    const ids = [...new Set(lines.map((l) => l.productId))];
    const result = await this.sb.from('products').select('id,name,current_stock,unit_label').in('id', ids);
    checkError(result);
    const products = asRows(result.data).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      currentStock: Number(r.current_stock),
      unitLabel: String(r.unit_label),
    }));
    const problem = validateInvoiceStock(lines, products, ws.allowNegativeStock, committed);
    if (problem) throw new SupabaseError(`${problem} (invoice ${invoiceNumber})`);
  }

  /**
   * Apply net stock deltas for a sent invoice: adjust products.current_stock
   * and write one immutable 'sale' movement per product, so the inventory
   * trail shows exactly which invoice moved what. Negative-stock policy is
   * re-checked here (defensively) before each write.
   */
  private async applySaleDeltas(invoiceNumber: string, deltas: ReadonlyArray<{ productId: UUID; delta: number }>): Promise<void> {
    if (deltas.length === 0) return;
    const ws = await this.workspace.get();
    for (const { productId, delta } of deltas) {
      const existing = asRow(
        unwrap(await this.sb.from('products').select('id,name,current_stock,unit_label,workspace_id').eq('id', productId).single()),
      );
      const currentStock = Number(existing.current_stock);
      const next = currentStock + delta;
      if (!ws.allowNegativeStock && next < 0) {
        throw new SupabaseError(`Not enough stock for “${String(existing.name)}”: only ${currentStock} ${String(existing.unit_label)} left.`);
      }
      checkError(
        await this.sb.from('products').update({ current_stock: next, updated_at: new Date().toISOString() }).eq('id', productId),
      );
      checkError(
        await this.sb.from('stock_movements').insert({
          workspace_id: this.workspaceId,
          product_id: productId,
          delta,
          reason: 'sale',
          note: `Sale — invoice ${invoiceNumber}`,
        }),
      );
    }
  }

  /**
   * Client-side duplicate phone/email pre-check — the same rule the demo client
   * enforces and the customer form promises ("Floww warns when a phone/email
   * already exists"). Advisory only: the database deliberately has no unique
   * constraint on contact fields (two people may legitimately share a shop
   * phone), so a race between two clients can still slip a duplicate through.
   */
  private async assertCustomerContactsFree(
    phone: string | null | undefined,
    email: string | null | undefined,
    exceptId?: UUID,
  ): Promise<void> {
    if (!phone && !email) return;
    const rows = asRows(unwrap(await this.sb.from('customers').select('id,name,phone,email')));
    const clash = rows.find(
      (r) =>
        String(r.id) !== exceptId &&
        ((phone !== null && phone !== undefined && String(r.phone ?? '') === phone) ||
          (email !== null && email !== undefined && String(r.email ?? '') === email)),
    );
    if (clash) {
      throw new SupabaseError(`A customer with this ${phone ? 'phone' : 'email'} already exists: ${String(clash.name)}.`);
    }
  }

  workspace = {
    get: async (): Promise<Workspace> => {
      const row = unwrap(await this.sb.from('workspaces').select('*').eq('id', this.workspaceId).single());
      return mapWorkspace(asRow(row));
    },
    update: async (patch: Partial<Pick<Workspace, 'name' | 'currency' | 'allowNegativeStock'>>): Promise<Workspace> => {
      const row = unwrap(
        await this.sb
          .from('workspaces')
          .update({
            name: patch.name,
            currency: patch.currency,
            allow_negative_stock: patch.allowNegativeStock,
            updated_at: new Date().toISOString(),
          })
          .eq('id', this.workspaceId)
          .select()
          .single(),
      );
      return mapWorkspace(asRow(row));
    },
  };

  customers = {
    list: async () => {
      const rows = unwrap(await this.sb.from('customers').select('*').order('name'));
      return asRows(rows).map(mapCustomer);
    },
    create: async (input: CustomerInput) => {
      await this.assertCustomerContactsFree(input.phone || null, input.email || null);
      const row = unwrap(
        await this.sb
          .from('customers')
          .insert({ workspace_id: this.workspaceId, name: input.name, phone: input.phone || null, email: input.email || null, company: input.company || null, notes: input.notes || null })
          .select()
          .single(),
      );
      const customer = mapCustomer(asRow(row));
      this.log({ action: 'customer.created', entityType: 'customer', entityId: customer.id, summary: `Customer ${customer.name} added` });
      return customer;
    },
    update: async (id: UUID, patch: Partial<CustomerInput>) => {
      if (patch.phone !== undefined || patch.email !== undefined) {
        const phone = patch.phone === undefined ? null : patch.phone || null;
        const email = patch.email === undefined ? null : patch.email || null;
        await this.assertCustomerContactsFree(phone, email, id);
      }
      const row = unwrap(
        await this.sb
          .from('customers')
          .update({
            ...defined({
              name: patch.name,
              phone: patch.phone === undefined ? undefined : patch.phone || null,
              email: patch.email === undefined ? undefined : patch.email || null,
              company: patch.company === undefined ? undefined : patch.company || null,
              notes: patch.notes === undefined ? undefined : patch.notes || null,
            }),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select()
          .single(),
      );
      return mapCustomer(asRow(row));
    },
    remove: async (id: UUID) => {
      // invoices.customer_id is ON DELETE RESTRICT — fail with a readable message instead of a raw FK error.
      const used = await this.sb.from('invoices').select('id').eq('customer_id', id).limit(1);
      checkError(used);
      if ((used.data ?? []).length > 0) {
        throw new SupabaseError('This customer has invoices and cannot be removed.');
      }
      unwrap(await this.sb.from('customers').delete().eq('id', id).select().single());
    },
  };

  invoices = {
    list: async () => {
      const rows = unwrap(
        await this.sb.from('invoices').select('*, items:invoice_items(*), payments:invoice_payments(*)').order('created_at', { ascending: false }),
      );
      return asRows(rows).map((r) => this.relateInvoice(r));
    },
    get: async (id: UUID) => this.fetchInvoice(id),
    create: async (input: InvoiceInput) => {
      // Stock sufficiency is checked BEFORE anything is written, so a blocked
      // invoice never leaves half-created rows behind.
      const sent = input.baseStatus === 'sent';
      if (sent) {
        await this.assertSaleStockFits(input.number, SupabaseDataClient.productLines(input.items), []);
      }
      const invoiceRow = unwrap(
        await this.sb
          .from('invoices')
          .insert({
            workspace_id: this.workspaceId,
            number: input.number,
            customer_id: input.customerId,
            issue_date: input.issueDate,
            due_date: input.dueDate,
            base_status: input.baseStatus,
            discount_type: input.discountType,
            // Percent points keep their fraction (7.5% VAT is real); fixed amounts
            // are already integer minor units, so rounding there is just defensive.
            discount_value: input.discountType === 'percent' ? input.discountValue : Math.round(input.discountValue),
            tax_type: input.taxType,
            tax_value: input.taxType === 'percent' ? input.taxValue : Math.round(input.taxValue),
            tax_label: input.taxLabel,
            notes: input.notes || null,
            sent_at: input.baseStatus === 'sent' ? new Date().toISOString() : null,
          })
          .select()
          .single(),
      );
      const invoiceId = String((invoiceRow as Record<string, unknown>).id);
      const items = input.items.map((it) => ({ workspace_id: this.workspaceId, invoice_id: invoiceId, description: it.description, quantity: it.quantity, unit_price: Math.round(it.unitPrice), product_id: it.productId ?? null }));
      if (items.length > 0) checkError(await this.sb.from('invoice_items').insert(items));
      if (sent) {
        await this.applySaleDeltas(input.number, invoiceStockDeltas([], SupabaseDataClient.productLines(input.items)));
      }
      const customerName = (await this.customers.list()).find((c) => c.id === input.customerId)?.name ?? 'customer';
      this.log({ action: input.baseStatus === 'draft' ? 'invoice.draft_created' : 'invoice.created', entityType: 'invoice', entityId: invoiceId, summary: `Invoice ${input.number} created for ${customerName}` });
      return this.fetchInvoice(invoiceId);
    },
    update: async (id: UUID, patch: Partial<InvoiceInput>) => {
      const before = await this.fetchInvoice(id);
      const { items, ...rest } = patch;
      if (Object.keys(rest).length > 0) {
        // A percent/fixed value must be scaled by its OWN type. When a partial
        // patch carries a value without the matching type, fall back to the
        // stored type — assuming "fixed" for a percent value would round 7.5
        // into 8 and silently change the invoice's math.
        let discountType = rest.discountType;
        let taxType = rest.taxType;
        if ((discountType === undefined && rest.discountValue !== undefined) || (taxType === undefined && rest.taxValue !== undefined)) {
          const current = asRow(unwrap(await this.sb.from('invoices').select('discount_type,tax_type').eq('id', id).single()));
          discountType = discountType ?? (current.discount_type as InvoiceInput['discountType']);
          taxType = taxType ?? (current.tax_type as InvoiceInput['taxType']);
        }
        unwrap(
          await this.sb
            .from('invoices')
            .update({
              ...defined({
                number: rest.number,
                customer_id: rest.customerId,
                issue_date: rest.issueDate,
                due_date: rest.dueDate,
                base_status: rest.baseStatus,
                discount_type: rest.discountType,
                discount_value: rest.discountValue !== undefined ? (discountType === 'percent' ? rest.discountValue : Math.round(rest.discountValue)) : undefined,
                tax_type: rest.taxType,
                tax_value: rest.taxValue !== undefined ? (taxType === 'percent' ? rest.taxValue : Math.round(rest.taxValue)) : undefined,
                tax_label: rest.taxLabel,
                notes: rest.notes === undefined ? undefined : rest.notes ?? null,
              }),
              updated_at: new Date().toISOString(),
            })
            .eq('id', id)
            .select()
            .single(),
        );
      }
      if (items) {
        // Replace line items wholesale (simplest correct strategy for an MVP edit form).
        // No .single() here: the delete legitimately affects 0..n rows, and .single()
        // would turn a multi-row result into an error AFTER the rows are already gone.
        checkError(await this.sb.from('invoice_items').delete().eq('invoice_id', id));
        if (items.length > 0) {
          checkError(
            await this.sb
              .from('invoice_items')
              .insert(items.map((it) => ({ workspace_id: this.workspaceId, invoice_id: id, description: it.description, quantity: it.quantity, unit_price: Math.round(it.unitPrice), product_id: it.productId ?? null }))),
          );
        }
      }
      const after = await this.fetchInvoice(id);
      // Sent invoices keep stock in sync: only the NET change is applied
      // (reduce a line → some stock comes back; raise it → more goes out).
      // Draft→sent through the edit form deducts the full new quantity.
      if (after.baseStatus === 'sent') {
        await this.assertSaleStockFits(after.number, SupabaseDataClient.productLines(after.items), before.baseStatus === 'sent' ? SupabaseDataClient.productLines(before.items) : []);
        await this.applySaleDeltas(after.number, invoiceStockDeltas(before.baseStatus === 'sent' ? SupabaseDataClient.productLines(before.items) : [], SupabaseDataClient.productLines(after.items)));
      }
      return after;
    },
    remove: async (id: UUID) => {
      const invoice = await this.fetchInvoice(id);
      if (invoice.baseStatus === 'sent') throw new SupabaseError('Only drafts can be deleted.');
      unwrap(await this.sb.from('invoices').delete().eq('id', id).select().single());
    },
    markSent: async (id: UUID) => {
      const before = await this.fetchInvoice(id);
      unwrap(
        await this.sb
          .from('invoices')
          .update({ base_status: 'sent', sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq('id', id)
          .select()
          .single(),
      );
      const invoice = await this.fetchInvoice(id);
      if (before.baseStatus === 'draft') {
        await this.assertSaleStockFits(invoice.number, SupabaseDataClient.productLines(invoice.items), []);
        await this.applySaleDeltas(invoice.number, invoiceStockDeltas([], SupabaseDataClient.productLines(invoice.items)));
      }
      this.log({ action: 'invoice.sent', entityType: 'invoice', entityId: id, summary: `Invoice ${invoice.number} marked as sent` });
      return invoice;
    },
    addPayment: async (invoiceId: UUID, payment: PaymentInput) => {
      const invoice = await this.fetchInvoice(invoiceId);
      if (invoice.baseStatus === 'draft') throw new SupabaseError('Mark the invoice as sent before recording payments.');
      const totals = computeInvoiceTotals(invoice);
      const due = totals.total - invoice.payments.reduce((acc, p) => acc + p.amount, 0);
      if (Math.round(payment.amount) > due) throw new SupabaseError('Payment cannot exceed the remaining balance.');
      unwrap(
        await this.sb
          .from('invoice_payments')
          .insert({ workspace_id: this.workspaceId, invoice_id: invoiceId, amount: Math.round(payment.amount), paid_at: payment.paidAt, method: payment.method, note: payment.note || null })
          .select()
          .single(),
      );
      const paidSum = invoice.payments.reduce((acc, p) => acc + p.amount, 0) + Math.round(payment.amount);
      this.log({
        action: 'payment.recorded',
        entityType: 'payment',
        entityId: invoiceId,
        summary: paidSum >= totals.total ? `Payment recorded for ${invoice.number} (paid in full)` : `Partial payment recorded for ${invoice.number}`,
      });
      return this.fetchInvoice(invoiceId);
    },
    removePayment: async (invoiceId: UUID, paymentId: UUID) => {
      unwrap(await this.sb.from('invoice_payments').delete().eq('id', paymentId).eq('invoice_id', invoiceId).select().single());
      const invoice = await this.fetchInvoice(invoiceId);
      this.log({ action: 'payment.removed', entityType: 'payment', entityId: invoiceId, summary: `Payment removed from ${invoice.number}` });
      return invoice;
    },
  };

  products = {
    list: async () => {
      const rows = unwrap(await this.sb.from('products').select('*').eq('archived', false).order('name'));
      return asRows(rows).map(mapProduct);
    },
    create: async (input: ProductInput) => {
      await this.assertSkuAvailable(input.sku);
      const row = unwrap(
        await this.sb
          .from('products')
          .insert({ workspace_id: this.workspaceId, name: input.name, sku: input.sku, category: input.category, description: input.description || null, current_stock: input.currentStock, reorder_level: input.reorderLevel, unit_cost: Math.round(input.unitCost), selling_price: Math.round(input.sellingPrice), unit_label: input.unitLabel })
          .select()
          .single(),
      );
      const product = mapProduct(asRow(row));
      if (product.currentStock > 0) {
        checkError(
          await this.sb.from('stock_movements').insert({ workspace_id: this.workspaceId, product_id: product.id, delta: product.currentStock, reason: 'initial', note: 'Opening stock' }),
        );
      }
      this.log({ action: 'product.created', entityType: 'product', entityId: product.id, summary: `Product ${product.name} added` });
      return product;
    },
    update: async (id: UUID, patch: Partial<ProductInput>) => {
      const existing = unwrap(await this.sb.from('products').select('*').eq('id', id).single());
      const before = mapProduct(existing as Record<string, unknown>);
      if (patch.sku !== undefined) {
        await this.assertSkuAvailable(patch.sku, id);
      }
      if (patch.currentStock !== undefined && patch.currentStock !== before.currentStock) {
        // Validate BEFORE the row is written — rejecting afterwards would leave the bad value saved.
        const ws = await this.workspace.get();
        if (!ws.allowNegativeStock && patch.currentStock < 0) throw new SupabaseError('Stock cannot be negative. Adjust via stock in/out instead.');
      }
      const row = unwrap(
        await this.sb
          .from('products')
          .update({
            ...defined({
              name: patch.name,
              sku: patch.sku,
              category: patch.category,
              description: patch.description === undefined ? undefined : patch.description ?? null,
              current_stock: patch.currentStock,
              reorder_level: patch.reorderLevel,
              unit_cost: patch.unitCost !== undefined ? Math.round(patch.unitCost) : undefined,
              selling_price: patch.sellingPrice !== undefined ? Math.round(patch.sellingPrice) : undefined,
              unit_label: patch.unitLabel,
            }),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select()
          .single(),
      );
      const product = mapProduct(asRow(row));
      if (patch.currentStock !== undefined && patch.currentStock !== before.currentStock) {
        checkError(
          await this.sb.from('stock_movements').insert({ workspace_id: this.workspaceId, product_id: id, delta: product.currentStock - before.currentStock, reason: 'adjustment', note: 'Corrected via product edit' }),
        );
      }
      return product;
    },
    remove: async (id: UUID) => {
      const row = unwrap(await this.sb.from('products').update({ archived: true, updated_at: new Date().toISOString() }).eq('id', id).select().single());
      const product = mapProduct(asRow(row));
      this.log({ action: 'product.archived', entityType: 'product', entityId: id, summary: `Product ${product.name} archived` });
    },
    adjustStock: async (input: StockAdjustmentInput) => {
      const existing = unwrap(await this.sb.from('products').select('*').eq('id', input.productId).single());
      const product = mapProduct(existing as Record<string, unknown>);
      const ws = await this.workspace.get();
      const error = validateStockAdjustment(product.currentStock, input.delta, ws.allowNegativeStock);
      if (error) throw new SupabaseError(error);
      unwrap(
        await this.sb
          .from('products')
          .update({ current_stock: product.currentStock + input.delta, updated_at: new Date().toISOString() })
          .eq('id', input.productId)
          .select()
          .single(),
      );
      unwrap(
        await this.sb
          .from('stock_movements')
          .insert({ workspace_id: this.workspaceId, product_id: input.productId, delta: input.delta, reason: input.reason, note: input.note || null })
          .select()
          .single(),
      );
      this.log({ action: 'stock.adjusted', entityType: 'stock', entityId: input.productId, summary: `${input.delta > 0 ? 'Stock in' : 'Stock out'}: ${Math.abs(input.delta)} ${product.unitLabel} ${product.name}` });
      return { ...product, currentStock: product.currentStock + input.delta };
    },
  };

  movements = {
    list: async (productId?: UUID) => {
      const query = this.sb.from('stock_movements').select('*').order('created_at', { ascending: false }).limit(5000);
      const rows = unwrap(productId ? await query.eq('product_id', productId) : await query);
      return asRows(rows).map(mapStockMovement);
    },
  };

  scenarios = {
    list: async () => {
      const rows = unwrap(await this.sb.from('pricing_scenarios').select('*').order('updated_at', { ascending: false }));
      return asRows(rows).map(mapPricingScenario);
    },
    create: async (input: PricingScenarioInput) => {
      const row = unwrap(
        await this.sb
          .from('pricing_scenarios')
          .insert({ workspace_id: this.workspaceId, name: input.name, product_name: input.productName, unit_variable_cost: Math.round(input.unitVariableCost), fixed_costs: Math.round(input.fixedCosts), target_margin_pct: input.targetMarginPct, planned_volume: input.plannedVolume })
          .select()
          .single(),
      );
      const scenario = mapPricingScenario(asRow(row));
      this.log({ action: 'pricing.saved', entityType: 'pricing', entityId: scenario.id, summary: `Pricing scenario saved: ${scenario.name}` });
      return scenario;
    },
    update: async (id: UUID, patch: Partial<PricingScenarioInput>) => {
      // Same partial-patch semantics as every other entity: only supplied keys are
      // sent, so absent columns keep their stored values — including planned_volume,
      // which an omitted key must never null out.
      const row = unwrap(
        await this.sb
          .from('pricing_scenarios')
          .update({
            ...defined({
              name: patch.name,
              product_name: patch.productName,
              unit_variable_cost: patch.unitVariableCost !== undefined ? Math.round(patch.unitVariableCost) : undefined,
              fixed_costs: patch.fixedCosts !== undefined ? Math.round(patch.fixedCosts) : undefined,
              target_margin_pct: patch.targetMarginPct,
              planned_volume: patch.plannedVolume,
            }),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select()
          .single(),
      );
      return mapPricingScenario(asRow(row));
    },
    remove: async (id: UUID) => {
      unwrap(await this.sb.from('pricing_scenarios').delete().eq('id', id).select().single());
    },
  };

  leads = {
    list: async () => {
      const rows = unwrap(await this.sb.from('leads').select('*').order('created_at', { ascending: false }));
      return asRows(rows).map(mapLead);
    },
    create: async (input: LeadInput) => {
      const row = unwrap(
        await this.sb
          .from('leads')
          .insert({ workspace_id: this.workspaceId, name: input.name, business: input.business || null, contact_detail: input.contactDetail, source: input.source, potential_value: input.potentialValue ? Math.round(input.potentialValue) : null, stage: input.stage, notes: input.notes || null, next_follow_up_date: input.nextFollowUpDate || null })
          .select()
          .single(),
      );
      const lead = mapLead(asRow(row));
      this.log({ action: 'lead.created', entityType: 'lead', entityId: lead.id, summary: `Lead ${lead.name} added` });
      return lead;
    },
    update: async (id: UUID, patch: Partial<LeadInput & { stage: LeadInput['stage'] }>) => {
      const existing = unwrap(await this.sb.from('leads').select('*').eq('id', id).single());
      const before = mapLead(existing as Record<string, unknown>);
      const row = unwrap(
        await this.sb
          .from('leads')
          .update({
            ...defined({
              name: patch.name,
              business: patch.business === undefined ? undefined : patch.business ?? null,
              contact_detail: patch.contactDetail,
              source: patch.source,
              potential_value: patch.potentialValue !== undefined ? (patch.potentialValue ? Math.round(patch.potentialValue) : null) : undefined,
              stage: patch.stage,
              notes: patch.notes === undefined ? undefined : patch.notes ?? null,
              next_follow_up_date: patch.nextFollowUpDate !== undefined ? patch.nextFollowUpDate || null : undefined,
            }),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select()
          .single(),
      );
      const lead = mapLead(asRow(row));
      if (patch.stage && patch.stage !== before.stage) {
        this.log({ action: 'lead.stage_changed', entityType: 'lead', entityId: id, summary: `Lead ${lead.name} moved to ${LEAD_STAGE_LABELS[patch.stage]}` });
      } else if (patch.nextFollowUpDate && patch.nextFollowUpDate !== before.nextFollowUpDate) {
        // Only an actual new date is a "scheduled" event — clearing one is not.
        this.log({ action: 'lead.followup_scheduled', entityType: 'lead', entityId: id, summary: `Follow-up for ${lead.name} scheduled` });
      }
      return lead;
    },
    remove: async (id: UUID) => {
      unwrap(await this.sb.from('leads').delete().eq('id', id).select().single());
    },
  };

  interactions = {
    listByLead: async (leadId: UUID) => {
      const rows = unwrap(await this.sb.from('lead_interactions').select('*').eq('lead_id', leadId).order('created_at', { ascending: false }));
      return asRows(rows).map(mapLeadInteraction);
    },
    log: async (input: LeadInteractionInput) => {
      const row = unwrap(
        await this.sb
          .from('lead_interactions')
          .insert({ workspace_id: this.workspaceId, lead_id: input.leadId, type: input.type, note: input.note, next_follow_up_date: input.nextFollowUpDate || null })
          .select()
          .single(),
      );
      const existing = unwrap(await this.sb.from('leads').select('*').eq('id', input.leadId).single());
      const leadBefore = mapLead(asRow(existing));
      // Logging a contact only rewrites the follow-up when a new date was given:
      // a FUTURE reminder survives a quick check-in call, while a due/overdue
      // reminder is considered served by this contact and cleared so the alert stops.
      const leadUpdate: Record<string, unknown> = {
        last_contacted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (input.nextFollowUpDate) {
        leadUpdate.next_follow_up_date = input.nextFollowUpDate;
      } else if (leadBefore.nextFollowUpDate && leadBefore.nextFollowUpDate <= todayISO()) {
        leadUpdate.next_follow_up_date = null;
      }
      unwrap(
        await this.sb
          .from('leads')
          .update(leadUpdate)
          .eq('id', input.leadId)
          .select()
          .single(),
      );
      this.log({ action: 'interaction.logged', entityType: 'interaction', entityId: input.leadId, summary: `${input.type} logged with ${leadBefore.name}` });
      return mapLeadInteraction(asRow(row));
    },
  };

  complaints = {
    list: async () => {
      const rows = unwrap(await this.sb.from('complaints').select('*').order('created_at', { ascending: false }));
      return asRows(rows).map(mapComplaint);
    },
    create: async (input: ComplaintInput) => {
      const row = unwrap(
        await this.sb
          .from('complaints')
          .insert({ workspace_id: this.workspaceId, customer_id: input.customerId, customer_name: input.customerName, message: input.message, category: input.category, priority: input.priority, status: 'new', flagged: input.flagged, matched_rules: input.matchedRules })
          .select()
          .single(),
      );
      const complaint = mapComplaint(asRow(row));
      this.log({ action: 'complaint.created', entityType: 'complaint', entityId: complaint.id, summary: `Feedback from ${complaint.customerName} recorded` });
      return complaint;
    },
    update: async (id: UUID, patch: ComplaintPatch) => {
      const before = mapComplaint(asRow(unwrap(await this.sb.from('complaints').select('*').eq('id', id).single())));
      const row = unwrap(
        await this.sb
          .from('complaints')
          .update({
            ...defined({
              category: patch.category,
              priority: patch.priority,
              status: patch.status,
              assigned_to: patch.assignedTo,
              reply_draft: patch.replyDraft,
              resolution_note: patch.resolutionNote,
              customer_id: patch.customerId,
              customer_name: patch.customerName,
              message: patch.message,
            }),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select()
          .single(),
      );
      const complaint = mapComplaint(asRow(row));
      if (patch.status && patch.status !== before.status) {
        this.log({ action: patch.status === 'resolved' ? 'complaint.resolved' : 'complaint.status_changed', entityType: 'complaint', entityId: id, summary: `Complaint from ${complaint.customerName} → ${patch.status.replace('_', ' ')}` });
      }
      return complaint;
    },
    remove: async (id: UUID) => {
      unwrap(await this.sb.from('complaints').delete().eq('id', id).select().single());
    },
  };

  activity = {
    list: async (limit = 20) => {
      const rows = unwrap(await this.sb.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(limit));
      return asRows(rows).map(mapActivityLog);
    },
  };
}

/* ------------------------------- Auth helpers ------------------------------- */

export async function fetchMyWorkspaceId(): Promise<UUID | null> {
  const sb = getSupabaseClient();
  const { data } = await sb.from('workspace_members').select('workspace_id').limit(1);
  const list = asRows(data ?? []) as Array<{ workspace_id: string }>;
  return list.length > 0 ? list[0].workspace_id : null;
}

/**
 * Read the signed-in user's OWN suspension row (RLS allows owner-select only).
 * Returns null when the account is not suspended — or when migration 0006 has
 * not been applied yet (missing table is treated as "no suspension", mirroring
 * the admins-table handling), never as an error the user must debug.
 */
export async function fetchMySuspension(): Promise<{ reason: string; suspendedAt: string } | null> {
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('user_suspensions')
    .select('reason, suspended_at')
    .maybeSingle();
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === '42P01' || code === 'PGRST205') return null;
    throw error;
  }
  if (!data) return null;
  const row = asRow(data);
  return { reason: String(row.reason ?? ''), suspendedAt: String(row.suspended_at ?? '') };
}

export async function createWorkspaceWithMembership(name: string): Promise<UUID> {
  const sb = getSupabaseClient();
  const { data: sessionData } = await sb.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) throw new SupabaseError('You must be signed in to create a workspace.');
  // A SECURITY DEFINER function creates the workspace AND the owner membership in one
  // transaction. A plain insert can never satisfy the membership check (the workspace
  // does not exist yet) and letting clients insert membership rows freely would let
  // anyone join any workspace.
  const { data, error } = await sb.rpc('create_workspace', { workspace_name: name, member_name: user.email ?? 'Owner' });
  if (error) throw new SupabaseError(error.message, error.code);
  if (!data) throw new SupabaseError('The workspace was not created.');
  return String(data);
}
