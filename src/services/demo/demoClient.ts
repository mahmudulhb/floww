import type {
  ActivityInput,
  ActivityLog,
  Complaint,
  ComplaintInput,
  ComplaintPatch,
  Customer,
  CustomerInput,
  DataClient,
  InvoiceInput,
  InvoiceWithRelations,
  Lead,
  LeadInput,
  LeadInteraction,
  LeadInteractionInput,
  MovementReason,
  PaymentInput,
  PricingScenario,
  PricingScenarioInput,
  Product,
  ProductInput,
  StockAdjustmentInput,
  StockMovement,
  Workspace,
} from '@/types';
import { uid, nowISO } from '@/lib/utils';
import { todayISO } from '@/lib/date';
import { computeInvoiceTotals } from '@/lib/calculations/invoice';
import { invoiceStockDeltas, validateInvoiceStock, validateStockAdjustment, type ProductLine } from '@/lib/calculations/stock';
import { LEAD_STAGE_LABELS } from '@/lib/calculations/leads';
import { buildDemoSeed, type DemoData } from './seed';

/**
 * Demo-mode data client.
 *
 * Persists to localStorage under a single versioned key. Implements the exact same
 * DataClient interface as the Supabase client, so swapping data layers never
 * touches UI code. In demo mode the actor is always "Owner (demo)" and nothing
 * is sent to any server.
 */

const STORAGE_KEY = 'floww.demo.workspace.v1';
export const DEMO_ACTOR = 'Owner';

export class DemoStorageError extends Error {}

function readStorage(): DemoData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DemoData;
  } catch {
    return null;
  }
}

function writeStorage(data: DemoData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    throw new DemoStorageError(err instanceof Error ? err.message : 'Could not persist demo data.');
  }
}

export class DemoDataClient implements DataClient {
  readonly mode = 'demo' as const;
  private data: DemoData;

  constructor(initial?: DemoData) {
    this.data = initial ?? readStorage() ?? buildDemoSeed();
    writeStorage(this.data);
  }

  private save(): void {
    writeStorage(this.data);
  }

  private log(input: ActivityInput): void {
    const entry = {
      id: uid(),
      workspaceId: this.data.workspace.id,
      actor: DEMO_ACTOR,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      summary: input.summary,
      createdAt: nowISO(),
    };
    this.data.activityLogs = [entry, ...this.data.activityLogs].slice(0, 300);
  }

  /** Implements the optional DataClient.demo namespace (used by useResetDemo). */
  demo = {
    reset: async (): Promise<void> => {
      this.data = buildDemoSeed();
      this.save();
    },
  };

  /* ------------------------------- Workspace ------------------------------- */

  /** Only product-linked lines touch stock; free-text items are ignored. */
  private static productLines(items: ReadonlyArray<{ productId?: string | null; quantity: number }>): ProductLine[] {
    return items.filter((it) => it.productId).map((it) => ({ productId: it.productId as string, quantity: it.quantity }));
  }

  /** Refuse to send an invoice whose product lines would push stock below zero. */
  private assertSaleStockFits(
    invoiceNumber: string,
    lines: ReadonlyArray<ProductLine>,
    committed: ReadonlyArray<ProductLine>,
  ): void {
    if (lines.length === 0) return;
    const products = this.data.products.filter((p) => lines.some((l) => l.productId === p.id));
    const problem = validateInvoiceStock(lines, products, this.data.workspace.allowNegativeStock, committed);
    if (problem) throw new Error(`${problem} (invoice ${invoiceNumber})`);
  }

  /** Apply net stock deltas for a sent invoice, with one 'sale' movement per product. */
  private applySaleDeltas(invoiceNumber: string, deltas: ReadonlyArray<{ productId: string; delta: number }>): void {
    for (const { productId, delta } of deltas) {
      const product = this.data.products.find((p) => p.id === productId);
      if (!product) continue;
      const next = product.currentStock + delta;
      if (!this.data.workspace.allowNegativeStock && next < 0) {
        throw new Error(`Not enough stock for “${product.name}”: only ${product.currentStock} ${product.unitLabel} left.`);
      }
      product.currentStock = next;
      product.updatedAt = nowISO();
      this.data.stockMovements.push({
        id: uid(),
        workspaceId: product.workspaceId,
        productId,
        delta,
        reason: 'sale',
        note: `Sale — invoice ${invoiceNumber}`,
        createdAt: nowISO(),
      });
    }
  }

  workspace = {
    get: async (): Promise<Workspace> => ({ ...this.data.workspace }),
    update: async (patch: Partial<Pick<Workspace, 'name' | 'currency' | 'allowNegativeStock'>>): Promise<Workspace> => {
      this.data.workspace = { ...this.data.workspace, ...patch, updatedAt: nowISO() };
      this.save();
      return { ...this.data.workspace };
    },
  };

  /* -------------------------------- Customers ------------------------------ */

  customers = {
    list: async (): Promise<Customer[]> => [...this.data.customers].sort((a, b) => a.name.localeCompare(b.name)),
    create: async (input: CustomerInput): Promise<Customer> => {
      const duplicate = this.data.customers.find(
        (c) => (input.phone && c.phone === input.phone) || (input.email && c.email === input.email),
      );
      if (duplicate) {
        throw new Error(`A customer with this ${input.phone ? 'phone' : 'email'} already exists: ${duplicate.name}.`);
      }
      const customer: Customer = {
        id: uid(),
        workspaceId: this.data.workspace.id,
        name: input.name,
        phone: input.phone || null,
        email: input.email || null,
        company: input.company || null,
        notes: input.notes || null,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      };
      this.data.customers.push(customer);
      this.log({ actor: DEMO_ACTOR, action: 'customer.created', entityType: 'customer', entityId: customer.id, summary: `Customer ${customer.name} added` });
      this.save();
      return customer;
    },
    update: async (id: string, patch: Partial<CustomerInput>): Promise<Customer> => {
      const idx = this.data.customers.findIndex((c) => c.id === id);
      if (idx < 0) throw new Error('Customer not found.');
      const existing = this.data.customers[idx];
      const duplicate = this.data.customers.find(
        (c) => c.id !== id && ((patch.phone && c.phone === patch.phone) || (patch.email && c.email === patch.email)),
      );
      if (duplicate) throw new Error(`Another customer already uses this phone/email: ${duplicate.name}.`);
      // Only keys present in the patch change; an explicit null clears the field.
      const updated: Customer = {
        ...existing,
        ...patch,
        phone: patch.phone === undefined ? existing.phone : patch.phone || null,
        email: patch.email === undefined ? existing.email : patch.email || null,
        company: patch.company === undefined ? existing.company : patch.company || null,
        notes: patch.notes === undefined ? existing.notes : patch.notes || null,
        updatedAt: nowISO(),
      };
      this.data.customers[idx] = updated;
      this.save();
      return updated;
    },
    remove: async (id: string): Promise<void> => {
      // Same rule as the database (invoices.customer_id ON DELETE RESTRICT).
      if (this.data.invoices.some((inv) => inv.customerId === id)) {
        throw new Error('This customer has invoices and cannot be removed.');
      }
      this.data.customers = this.data.customers.filter((c) => c.id !== id);
      this.save();
    },
  };

  /* --------------------------------- Invoices ------------------------------ */

  invoices = {
    list: async (): Promise<InvoiceWithRelations[]> =>
      [...this.data.invoices]
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .map((inv) => this.withRelations(inv)),
    get: async (id: string): Promise<InvoiceWithRelations> => {
      const inv = this.data.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found.');
      return this.withRelations(inv);
    },
    create: async (input: InvoiceInput): Promise<InvoiceWithRelations> => {
      const duplicate = this.data.invoices.find((i) => i.number === input.number);
      if (duplicate) throw new Error(`Invoice number ${input.number} already exists.`);
      const invoice = {
        id: uid(),
        workspaceId: this.data.workspace.id,
        number: input.number,
        customerId: input.customerId,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        baseStatus: input.baseStatus,
        discountType: input.discountType,
        discountValue: input.discountValue,
        taxType: input.taxType,
        taxValue: input.taxValue,
        taxLabel: input.taxLabel,
        notes: input.notes ?? null,
        sentAt: input.baseStatus === 'sent' ? nowISO() : null,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      };
      if (input.baseStatus === 'sent') {
        this.assertSaleStockFits(input.number, DemoDataClient.productLines(input.items), []);
      }
      const items = input.items.map((it) => ({ id: uid(), workspaceId: this.data.workspace.id, invoiceId: invoice.id, description: it.description, quantity: it.quantity, unitPrice: Math.round(it.unitPrice), productId: it.productId ?? null }));
      this.data.invoices.push(invoice);
      this.data.invoiceItems.push(...items);
      if (input.baseStatus === 'sent') {
        this.applySaleDeltas(input.number, invoiceStockDeltas([], DemoDataClient.productLines(input.items)));
      }
      const customerName = this.data.customers.find((c) => c.id === input.customerId)?.name ?? 'customer';
      this.log({ actor: DEMO_ACTOR, action: input.baseStatus === 'draft' ? 'invoice.draft_created' : 'invoice.created', entityType: 'invoice', entityId: invoice.id, summary: `Invoice ${invoice.number} created for ${customerName}` });
      this.save();
      return { ...invoice, items, payments: [] };
    },
    update: async (id: string, patch: Partial<InvoiceInput>): Promise<InvoiceWithRelations> => {
      const inv = this.data.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found.');
      if (patch.baseStatus === 'sent' && inv.baseStatus === 'draft') {
        return this.invoices.markSent(id);
      }
      const beforeSent = inv.baseStatus === 'sent';
      const beforeLines = beforeSent ? DemoDataClient.productLines(this.withRelations(inv).items) : [];
      Object.assign(inv, patch, { updatedAt: nowISO() });
      if (patch.items) {
        this.data.invoiceItems = this.data.invoiceItems.filter((it) => it.invoiceId !== id);
        this.data.invoiceItems.push(...patch.items.map((it) => ({ id: uid(), workspaceId: this.data.workspace.id, invoiceId: id, description: it.description, quantity: it.quantity, unitPrice: Math.round(it.unitPrice), productId: it.productId ?? null })));
      }
      // Sent invoices keep stock in sync — only the NET change is applied.
      if (inv.baseStatus === 'sent') {
        const afterLines = DemoDataClient.productLines(this.withRelations(inv).items);
        this.assertSaleStockFits(inv.number, afterLines, beforeLines);
        this.applySaleDeltas(inv.number, invoiceStockDeltas(beforeLines, afterLines));
      }
      this.save();
      return this.withRelations(inv);
    },
    remove: async (id: string): Promise<void> => {
      const inv = this.data.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found.');
      if (inv.baseStatus === 'sent') throw new Error('Only drafts can be deleted. Sent invoices have a payment history.');
      this.data.invoices = this.data.invoices.filter((i) => i.id !== id);
      this.data.invoiceItems = this.data.invoiceItems.filter((it) => it.invoiceId !== id);
      this.save();
    },
    markSent: async (id: string): Promise<InvoiceWithRelations> => {
      const inv = this.data.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found.');
      const wasDraft = inv.baseStatus === 'draft';
      inv.baseStatus = 'sent';
      inv.sentAt = inv.sentAt ?? nowISO();
      inv.updatedAt = nowISO();
      if (wasDraft) {
        const lines = DemoDataClient.productLines(this.withRelations(inv).items);
        this.assertSaleStockFits(inv.number, lines, []);
        this.applySaleDeltas(inv.number, invoiceStockDeltas([], lines));
      }
      const customerName = this.data.customers.find((c) => c.id === inv.customerId)?.name ?? 'customer';
      this.log({ actor: DEMO_ACTOR, action: 'invoice.sent', entityType: 'invoice', entityId: inv.id, summary: `Invoice ${inv.number} marked as sent to ${customerName}` });
      this.save();
      return this.withRelations(inv);
    },
    addPayment: async (invoiceId: string, payment: PaymentInput): Promise<InvoiceWithRelations> => {
      const inv = this.data.invoices.find((i) => i.id === invoiceId);
      if (!inv) throw new Error('Invoice not found.');
      if (inv.baseStatus === 'draft') throw new Error('Mark the invoice as sent before recording payments.');
      const rel = this.withRelations(inv);
      const totals = computeInvoiceTotals(rel);
      const due = totals.total - rel.payments.reduce((acc, p) => acc + p.amount, 0);
      if (payment.amount > due) {
        throw new Error('Payment cannot exceed the remaining balance.');
      }
      const record = {
        id: uid(),
        workspaceId: this.data.workspace.id,
        invoiceId,
        amount: Math.round(payment.amount),
        paidAt: payment.paidAt,
        method: payment.method,
        note: payment.note || null,
        createdAt: nowISO(),
      };
      this.data.invoicePayments.push(record);
      const paidSum = rel.payments.reduce((acc, p) => acc + p.amount, 0) + record.amount;
      this.log({
        actor: DEMO_ACTOR,
        action: 'payment.recorded',
        entityType: 'payment',
        entityId: invoiceId,
        summary: paidSum >= totals.total ? `Payment recorded for ${inv.number} (paid in full)` : `Partial payment recorded for ${inv.number}`,
      });
      this.save();
      return this.invoices.get(invoiceId);
    },
    removePayment: async (invoiceId: string, paymentId: string): Promise<InvoiceWithRelations> => {
      const inv = this.data.invoices.find((i) => i.id === invoiceId);
      if (!inv) throw new Error('Invoice not found.');
      const before = this.data.invoicePayments.length;
      this.data.invoicePayments = this.data.invoicePayments.filter((p) => !(p.id === paymentId && p.invoiceId === invoiceId));
      if (this.data.invoicePayments.length === before) throw new Error('Payment not found.');
      this.log({ actor: DEMO_ACTOR, action: 'payment.removed', entityType: 'payment', entityId: invoiceId, summary: `Payment removed from ${inv.number}` });
      this.save();
      return this.invoices.get(invoiceId);
    },
  };

  private withRelations(inv: DemoData['invoices'][number]): InvoiceWithRelations {
    return {
      ...inv,
      items: this.data.invoiceItems.filter((it) => it.invoiceId === inv.id),
      payments: [...this.data.invoicePayments.filter((p) => p.invoiceId === inv.id)].sort((a, b) => (a.paidAt < b.paidAt ? -1 : 1)),
    };
  }

  /* --------------------------------- Products ------------------------------ */

  products = {
    list: async (): Promise<Product[]> => [...this.data.products].filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name)),
    create: async (input: ProductInput): Promise<Product> => {
      const duplicate = this.data.products.find((p) => p.sku.toLowerCase() === input.sku.toLowerCase());
      if (duplicate) throw new Error(`SKU "${input.sku}" already exists (${duplicate.name}).`);
      const product: Product = {
        id: uid(),
        workspaceId: this.data.workspace.id,
        name: input.name,
        sku: input.sku,
        category: input.category,
        description: input.description || null,
        currentStock: input.currentStock,
        reorderLevel: input.reorderLevel,
        unitCost: Math.round(input.unitCost),
        sellingPrice: Math.round(input.sellingPrice),
        unitLabel: input.unitLabel,
        archived: false,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      };
      this.data.products.push(product);
      if (product.currentStock > 0) {
        this.data.stockMovements.push({ id: uid(), workspaceId: this.data.workspace.id, productId: product.id, delta: product.currentStock, reason: 'initial', note: 'Opening stock', createdAt: nowISO() });
      }
      this.log({ actor: DEMO_ACTOR, action: 'product.created', entityType: 'product', entityId: product.id, summary: `Product ${product.name} added` });
      this.save();
      return product;
    },
    update: async (id: string, patch: Partial<ProductInput>): Promise<Product> => {
      const idx = this.data.products.findIndex((p) => p.id === id);
      if (idx < 0) throw new Error('Product not found.');
      const existing = this.data.products[idx];
      if (patch.sku && patch.sku.toLowerCase() !== existing.sku.toLowerCase()) {
        const duplicate = this.data.products.find((p) => p.sku.toLowerCase() === patch.sku!.toLowerCase());
        if (duplicate) throw new Error(`SKU "${patch.sku}" already exists (${duplicate.name}).`);
      }
      // Stock edited directly in the product form → record a correction movement.
      if (patch.currentStock !== undefined && patch.currentStock !== existing.currentStock) {
        const delta = patch.currentStock - existing.currentStock;
        if (!this.data.workspace.allowNegativeStock && patch.currentStock < 0) {
          throw new Error('Stock cannot be negative. Adjust via stock in/out instead.');
        }
        this.data.stockMovements.push({ id: uid(), workspaceId: this.data.workspace.id, productId: id, delta, reason: 'adjustment' as MovementReason, note: 'Corrected via product edit', createdAt: nowISO() });
      }
      const updated: Product = { ...existing, ...patch, unitCost: patch.unitCost !== undefined ? Math.round(patch.unitCost) : existing.unitCost, sellingPrice: patch.sellingPrice !== undefined ? Math.round(patch.sellingPrice) : existing.sellingPrice, updatedAt: nowISO() };
      this.data.products[idx] = updated;
      this.save();
      return updated;
    },
    remove: async (id: string): Promise<void> => {
      const product = this.data.products.find((p) => p.id === id);
      if (!product) throw new Error('Product not found.');
      // Archive (soft delete) keeps stock movement history intact.
      product.archived = true;
      product.updatedAt = nowISO();
      this.log({ actor: DEMO_ACTOR, action: 'product.archived', entityType: 'product', entityId: product.id, summary: `Product ${product.name} archived` });
      this.save();
    },
    adjustStock: async (input: StockAdjustmentInput): Promise<Product> => {
      const product = this.data.products.find((p) => p.id === input.productId);
      if (!product) throw new Error('Product not found.');
      const error = validateStockAdjustment(product.currentStock, input.delta, this.data.workspace.allowNegativeStock);
      if (error) throw new Error(error);
      product.currentStock += input.delta;
      product.updatedAt = nowISO();
      const movement: StockMovement = { id: uid(), workspaceId: this.data.workspace.id, productId: product.id, delta: input.delta, reason: input.reason, note: input.note || null, createdAt: nowISO() };
      this.data.stockMovements.push(movement);
      this.log({ actor: DEMO_ACTOR, action: 'stock.adjusted', entityType: 'stock', entityId: product.id, summary: `${input.delta > 0 ? 'Stock in' : 'Stock out'}: ${Math.abs(input.delta)} ${product.unitLabel} ${product.name}` });
      this.save();
      return product;
    },
  };

  movements = {
    list: async (productId?: string): Promise<StockMovement[]> => {
      const list = productId
        ? this.data.stockMovements.filter((m) => m.productId === productId)
        : this.data.stockMovements;
      return [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    },
  };

  /* --------------------------------- Pricing ------------------------------- */

  scenarios = {
    list: async (): Promise<PricingScenario[]> =>
      [...this.data.pricingScenarios].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
    create: async (input: PricingScenarioInput): Promise<PricingScenario> => {
      const scenario: PricingScenario = {
        id: uid(),
        workspaceId: this.data.workspace.id,
        name: input.name,
        productName: input.productName,
        unitVariableCost: Math.round(input.unitVariableCost),
        fixedCosts: Math.round(input.fixedCosts),
        targetMarginPct: input.targetMarginPct,
        plannedVolume: input.plannedVolume,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      };
      this.data.pricingScenarios.push(scenario);
      this.log({ actor: DEMO_ACTOR, action: 'pricing.saved', entityType: 'pricing', entityId: scenario.id, summary: `Pricing scenario saved: ${scenario.name}` });
      this.save();
      return scenario;
    },
    update: async (id: string, patch: Partial<PricingScenarioInput>): Promise<PricingScenario> => {
      const idx = this.data.pricingScenarios.findIndex((s) => s.id === id);
      if (idx < 0) throw new Error('Scenario not found.');
      const existing = this.data.pricingScenarios[idx];
      // Partial-patch semantics (same as every other entity): keys absent from the
      // patch keep their current values — only supplied keys change.
      const updated: PricingScenario = {
        ...existing,
        ...patch,
        unitVariableCost: patch.unitVariableCost !== undefined ? Math.round(patch.unitVariableCost) : existing.unitVariableCost,
        fixedCosts: patch.fixedCosts !== undefined ? Math.round(patch.fixedCosts) : existing.fixedCosts,
        updatedAt: nowISO(),
      };
      this.data.pricingScenarios[idx] = updated;
      this.save();
      return updated;
    },
    remove: async (id: string): Promise<void> => {
      this.data.pricingScenarios = this.data.pricingScenarios.filter((s) => s.id !== id);
      this.save();
    },
  };

  /* ---------------------------------- Leads -------------------------------- */

  leads = {
    list: async (): Promise<Lead[]> => [...this.data.leads].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    create: async (input: LeadInput): Promise<Lead> => {
      const lead: Lead = {
        id: uid(),
        workspaceId: this.data.workspace.id,
        name: input.name,
        business: input.business || null,
        contactDetail: input.contactDetail,
        source: input.source,
        potentialValue: input.potentialValue ? Math.round(input.potentialValue) : null,
        stage: input.stage,
        notes: input.notes || null,
        nextFollowUpDate: input.nextFollowUpDate || null,
        lastContactedAt: null,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      };
      this.data.leads.push(lead);
      this.log({ actor: DEMO_ACTOR, action: 'lead.created', entityType: 'lead', entityId: lead.id, summary: `Lead ${lead.name} added` });
      this.save();
      return lead;
    },
    update: async (id: string, patch: Partial<LeadInput & { stage: Lead['stage'] }>): Promise<Lead> => {
      const idx = this.data.leads.findIndex((l) => l.id === id);
      if (idx < 0) throw new Error('Lead not found.');
      const existing = this.data.leads[idx];
      const updated: Lead = {
        ...existing,
        ...patch,
        potentialValue: patch.potentialValue !== undefined ? (patch.potentialValue ? Math.round(patch.potentialValue) : null) : existing.potentialValue,
        nextFollowUpDate: patch.nextFollowUpDate !== undefined ? patch.nextFollowUpDate || null : existing.nextFollowUpDate,
        updatedAt: nowISO(),
      };
      this.data.leads[idx] = updated;
      // Same logging rule as the Supabase client: a stage change wins, and the
      // "follow-up scheduled" entry only fires when a real date is set —
      // clearing a date never logs a bogus "scheduled" message.
      if (patch.stage && patch.stage !== existing.stage) {
        this.log({ actor: DEMO_ACTOR, action: 'lead.stage_changed', entityType: 'lead', entityId: id, summary: `Lead ${updated.name} moved to ${LEAD_STAGE_LABELS[patch.stage]}` });
      } else if (patch.nextFollowUpDate && patch.nextFollowUpDate !== existing.nextFollowUpDate) {
        this.log({ actor: DEMO_ACTOR, action: 'lead.followup_scheduled', entityType: 'lead', entityId: id, summary: `Follow-up for ${updated.name} scheduled` });
      }
      this.save();
      return updated;
    },
    remove: async (id: string): Promise<void> => {
      this.data.leads = this.data.leads.filter((l) => l.id !== id);
      this.data.leadInteractions = this.data.leadInteractions.filter((i) => i.leadId !== id);
      this.save();
    },
  };

  interactions = {
    listByLead: async (leadId: string): Promise<LeadInteraction[]> =>
      [...this.data.leadInteractions].filter((i) => i.leadId === leadId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    log: async (input: LeadInteractionInput): Promise<LeadInteraction> => {
      const lead = this.data.leads.find((l) => l.id === input.leadId);
      if (!lead) throw new Error('Lead not found.');
      const interaction: LeadInteraction = {
        id: uid(),
        workspaceId: this.data.workspace.id,
        leadId: input.leadId,
        type: input.type,
        note: input.note,
        nextFollowUpDate: input.nextFollowUpDate || null,
        createdAt: nowISO(),
      };
      this.data.leadInteractions.push(interaction);
      lead.lastContactedAt = interaction.createdAt;
      lead.updatedAt = nowISO();
      // Logging a contact only rewrites the follow-up when a new date was given:
      // a FUTURE reminder survives a quick check-in call, while a due/overdue
      // reminder is considered served by this contact and cleared so the alert stops.
      if (interaction.nextFollowUpDate) {
        lead.nextFollowUpDate = interaction.nextFollowUpDate;
      } else if (lead.nextFollowUpDate && lead.nextFollowUpDate <= todayISO()) {
        lead.nextFollowUpDate = null;
      }
      this.log({ actor: DEMO_ACTOR, action: 'interaction.logged', entityType: 'interaction', entityId: lead.id, summary: `${input.type} logged with ${lead.name}` });
      this.save();
      return interaction;
    },
  };

  /* ------------------------------- Complaints ------------------------------ */

  complaints = {
    list: async (): Promise<Complaint[]> =>
      [...this.data.complaints].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    create: async (input: ComplaintInput): Promise<Complaint> => {
      const complaint: Complaint = {
        id: uid(),
        workspaceId: this.data.workspace.id,
        customerId: input.customerId,
        customerName: input.customerName,
        message: input.message,
        category: input.category,
        priority: input.priority,
        status: 'new',
        assignedTo: null,
        flagged: input.flagged,
        matchedRules: input.matchedRules,
        replyDraft: null,
        resolutionNote: null,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      };
      this.data.complaints.push(complaint);
      this.log({ actor: DEMO_ACTOR, action: 'complaint.created', entityType: 'complaint', entityId: complaint.id, summary: `Feedback from ${complaint.customerName} recorded` });
      this.save();
      return complaint;
    },
    update: async (id: string, patch: ComplaintPatch): Promise<Complaint> => {
      const idx = this.data.complaints.findIndex((c) => c.id === id);
      if (idx < 0) throw new Error('Complaint not found.');
      const existing = this.data.complaints[idx];
      const updated = { ...existing, ...patch, updatedAt: nowISO() };
      this.data.complaints[idx] = updated;
      if (patch.status && patch.status !== existing.status) {
        this.log({
          actor: DEMO_ACTOR,
          action: patch.status === 'resolved' ? 'complaint.resolved' : 'complaint.status_changed',
          entityType: 'complaint',
          entityId: id,
          summary: `Complaint from ${updated.customerName} → ${patch.status.replace('_', ' ')}`,
        });
      }
      this.save();
      return updated;
    },
    remove: async (id: string): Promise<void> => {
      this.data.complaints = this.data.complaints.filter((c) => c.id !== id);
      this.save();
    },
  };

  /* --------------------------------- Activity ------------------------------ */

  activity = {
    // Newest first, mirroring the Supabase client's `order created_at desc`.
    // The seed array is intentionally not chronological, so an unsorted slice
    // would jumble the Overview feed and cut the newest entries off.
    list: async (limit = 20): Promise<ActivityLog[]> =>
      [...this.data.activityLogs]
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .slice(0, limit),
  };
}

export function demoToday(): string {
  return todayISO();
}
