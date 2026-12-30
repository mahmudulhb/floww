import type {
  ActivityLog,
  Complaint,
  Customer,
  Invoice,
  InvoiceItem,
  InvoicePayment,
  Lead,
  LeadInteraction,
  PricingScenario,
  Product,
  StockMovement,
  Workspace,
} from '@/types';

/**
 * Row mappers between Supabase snake_case rows and camelCase app types.
 * Kept in one place so schema drift shows up as compile errors here only.
 */

type Row = Record<string, unknown>;

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : v == null ? null : String(v);
}
function num(v: unknown): number {
  return typeof v === 'number' ? v : Number(v ?? 0);
}
function nstr(v: unknown): number | null {
  return v == null ? null : num(v);
}

export function mapWorkspace(row: Row): Workspace {
  return {
    id: String(row.id),
    name: String(row.name),
    currency: (row.currency as Workspace['currency']) ?? 'BDT',
    allowNegativeStock: Boolean(row.allow_negative_stock),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapCustomer(row: Row): Customer {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    phone: str(row.phone),
    email: str(row.email),
    company: str(row.company),
    notes: str(row.notes),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapInvoice(row: Row): Invoice {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    number: String(row.number),
    customerId: String(row.customer_id),
    issueDate: String(row.issue_date).slice(0, 10),
    dueDate: String(row.due_date).slice(0, 10),
    baseStatus: (row.base_status as Invoice['baseStatus']) ?? 'sent',
    discountType: (row.discount_type as Invoice['discountType']) ?? 'none',
    discountValue: num(row.discount_value),
    taxType: (row.tax_type as Invoice['taxType']) ?? 'none',
    taxValue: num(row.tax_value),
    taxLabel: str(row.tax_label) ?? '',
    notes: str(row.notes),
    sentAt: str(row.sent_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapInvoiceItem(row: Row): InvoiceItem {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    invoiceId: String(row.invoice_id),
    description: String(row.description),
    quantity: num(row.quantity),
    unitPrice: num(row.unit_price),
    productId: row.product_id == null ? null : String(row.product_id),
  };
}

export function mapInvoicePayment(row: Row): InvoicePayment {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    invoiceId: String(row.invoice_id),
    amount: num(row.amount),
    paidAt: String(row.paid_at).slice(0, 10),
    method: (row.method as InvoicePayment['method']) ?? 'other',
    note: str(row.note),
    createdAt: String(row.created_at),
  };
}

export function mapProduct(row: Row): Product {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    sku: String(row.sku),
    category: String(row.category),
    description: str(row.description),
    currentStock: num(row.current_stock),
    reorderLevel: num(row.reorder_level),
    unitCost: num(row.unit_cost),
    sellingPrice: num(row.selling_price),
    unitLabel: String(row.unit_label ?? 'pcs'),
    archived: Boolean(row.archived),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapStockMovement(row: Row): StockMovement {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    productId: String(row.product_id),
    delta: num(row.delta),
    reason: (row.reason as StockMovement['reason']) ?? 'adjustment',
    note: str(row.note),
    createdAt: String(row.created_at),
  };
}

export function mapPricingScenario(row: Row): PricingScenario {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    productName: String(row.product_name),
    unitVariableCost: num(row.unit_variable_cost),
    fixedCosts: num(row.fixed_costs),
    targetMarginPct: num(row.target_margin_pct),
    plannedVolume: nstr(row.planned_volume),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapLead(row: Row): Lead {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    business: str(row.business),
    contactDetail: String(row.contact_detail ?? ''),
    source: (row.source as Lead['source']) ?? 'other',
    potentialValue: nstr(row.potential_value),
    stage: (row.stage as Lead['stage']) ?? 'new',
    notes: str(row.notes),
    nextFollowUpDate: row.next_follow_up_date ? String(row.next_follow_up_date).slice(0, 10) : null,
    lastContactedAt: str(row.last_contacted_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapLeadInteraction(row: Row): LeadInteraction {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    leadId: String(row.lead_id),
    type: (row.type as LeadInteraction['type']) ?? 'other',
    note: String(row.note ?? ''),
    nextFollowUpDate: row.next_follow_up_date ? String(row.next_follow_up_date).slice(0, 10) : null,
    createdAt: String(row.created_at),
  };
}

export function mapComplaint(row: Row): Complaint {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    customerId: str(row.customer_id),
    customerName: String(row.customer_name ?? ''),
    message: String(row.message ?? ''),
    category: (row.category as Complaint['category']) ?? 'other',
    priority: (row.priority as Complaint['priority']) ?? 'normal',
    status: (row.status as Complaint['status']) ?? 'new',
    assignedTo: str(row.assigned_to),
    flagged: Boolean(row.flagged),
    matchedRules: Array.isArray(row.matched_rules) ? (row.matched_rules as string[]) : null,
    replyDraft: str(row.reply_draft),
    resolutionNote: str(row.resolution_note),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapActivityLog(row: Row): ActivityLog {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    actor: String(row.actor ?? ''),
    action: String(row.action ?? ''),
    entityType: (row.entity_type as ActivityLog['entityType']) ?? 'workspace',
    entityId: str(row.entity_id),
    summary: String(row.summary ?? ''),
    createdAt: String(row.created_at),
  };
}
