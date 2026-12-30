/** Floww domain types. Money is always stored as integer minor units (e.g. poisha). */

export type UUID = string;

export type CurrencyCode = 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';

export interface Workspace {
  id: UUID;
  name: string;
  currency: CurrencyCode;
  allowNegativeStock: boolean;
  createdAt: string;
  updatedAt: string;
}

/* ---------------------------------- Customers --------------------------------- */

export interface Customer {
  id: UUID;
  workspaceId: UUID;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerInput {
  name: string;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  notes?: string | null;
}

/* ---------------------------------- Invoices ---------------------------------- */

export type InvoiceBaseStatus = 'draft' | 'sent';
export type DerivedInvoiceStatus = 'draft' | 'unpaid' | 'partial' | 'paid' | 'overdue';
export type DiscountType = 'none' | 'percent' | 'fixed';
export type TaxType = 'none' | 'percent' | 'fixed';
export type PaymentMethod = 'cash' | 'bank_transfer' | 'mobile_payment' | 'other';

export interface Invoice {
  id: UUID;
  workspaceId: UUID;
  number: string;
  customerId: UUID;
  issueDate: string; // yyyy-MM-dd (local)
  dueDate: string; // yyyy-MM-dd (local)
  baseStatus: InvoiceBaseStatus;
  discountType: DiscountType;
  discountValue: number; // minor units, or percent points
  taxType: TaxType;
  taxValue: number; // minor units, or percent points
  taxLabel: string;
  notes: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItem {
  id: UUID;
  workspaceId: UUID;
  invoiceId: UUID;
  description: string;
  quantity: number;
  unitPrice: number; // minor units
  /** Linked inventory product — null for free-text ("custom") lines. */
  productId: UUID | null;
}

export interface InvoicePayment {
  id: UUID;
  workspaceId: UUID;
  invoiceId: UUID;
  amount: number; // minor units
  paidAt: string; // yyyy-MM-dd (local)
  method: PaymentMethod;
  note: string | null;
  createdAt: string;
}

export interface InvoiceWithRelations extends Invoice {
  items: InvoiceItem[];
  payments: InvoicePayment[];
}

export interface InvoiceLineInput {
  description: string;
  quantity: number;
  unitPrice: number; // minor units
  /** Product to deduct stock from when the invoice is sent (optional). */
  productId?: UUID | null;
}

export interface InvoiceInput {
  number: string;
  customerId: UUID;
  issueDate: string;
  dueDate: string;
  baseStatus: InvoiceBaseStatus;
  discountType: DiscountType;
  discountValue: number;
  taxType: TaxType;
  taxValue: number;
  taxLabel: string;
  notes?: string | null;
  items: InvoiceLineInput[];
}

export interface PaymentInput {
  amount: number; // minor units
  paidAt: string;
  method: PaymentMethod;
  note?: string | null;
}

/* ---------------------------------- Inventory --------------------------------- */

export interface Product {
  id: UUID;
  workspaceId: UUID;
  name: string;
  sku: string;
  category: string;
  description: string | null;
  currentStock: number;
  reorderLevel: number;
  unitCost: number; // minor units
  sellingPrice: number; // minor units
  unitLabel: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductInput {
  name: string;
  sku: string;
  category: string;
  description?: string | null;
  currentStock: number;
  reorderLevel: number;
  unitCost: number;
  sellingPrice: number;
  unitLabel: string;
}

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';
export type MovementReason = 'initial' | 'stock_in' | 'stock_out' | 'adjustment' | 'wastage' | 'return' | 'sale';

export interface StockMovement {
  id: UUID;
  workspaceId: UUID;
  productId: UUID;
  delta: number; // positive or negative quantity
  reason: MovementReason;
  note: string | null;
  createdAt: string;
}

export interface StockAdjustmentInput {
  productId: UUID;
  delta: number; // signed
  reason: MovementReason;
  note?: string | null;
}

/* ---------------------------------- Pricing ----------------------------------- */

export interface PricingScenario {
  id: UUID;
  workspaceId: UUID;
  name: string;
  productName: string;
  unitVariableCost: number; // minor units
  fixedCosts: number; // minor units
  targetMarginPct: number;
  plannedVolume: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface PricingScenarioInput {
  name: string;
  productName: string;
  unitVariableCost: number;
  fixedCosts: number;
  targetMarginPct: number;
  plannedVolume: number | null;
}

/* ----------------------------------- Sales ------------------------------------ */

export type LeadStage = 'new' | 'contacted' | 'qualified' | 'proposal' | 'won' | 'lost';
export type LeadSource = 'facebook' | 'website' | 'referral' | 'walk_in' | 'other';
export type InteractionType = 'call' | 'message' | 'meeting' | 'email' | 'other';

export interface Lead {
  id: UUID;
  workspaceId: UUID;
  name: string;
  business: string | null;
  contactDetail: string;
  source: LeadSource;
  potentialValue: number | null; // minor units
  stage: LeadStage;
  notes: string | null;
  nextFollowUpDate: string | null; // yyyy-MM-dd
  lastContactedAt: string | null; // ISO timestamp
  createdAt: string;
  updatedAt: string;
}

export interface LeadInput {
  name: string;
  business?: string | null;
  contactDetail: string;
  source: LeadSource;
  potentialValue?: number | null;
  stage: LeadStage;
  notes?: string | null;
  nextFollowUpDate?: string | null;
}

export interface LeadInteraction {
  id: UUID;
  workspaceId: UUID;
  leadId: UUID;
  type: InteractionType;
  note: string;
  nextFollowUpDate: string | null;
  createdAt: string;
}

export interface LeadInteractionInput {
  leadId: UUID;
  type: InteractionType;
  note: string;
  nextFollowUpDate?: string | null;
}

/* -------------------------------- Customer Care ------------------------------- */

export type ComplaintStatus = 'new' | 'in_progress' | 'waiting_customer' | 'resolved';
export type ComplaintPriority = 'low' | 'normal' | 'high' | 'urgent';
export type ComplaintCategory = 'delivery' | 'product_quality' | 'payment_refund' | 'service' | 'other';

export interface Complaint {
  id: UUID;
  workspaceId: UUID;
  customerId: UUID | null;
  customerName: string;
  message: string;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  status: ComplaintStatus;
  assignedTo: string | null;
  flagged: boolean;
  matchedRules: string[] | null;
  replyDraft: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ComplaintInput {
  customerId: UUID | null;
  customerName: string;
  message: string;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  flagged: boolean;
  matchedRules: string[] | null;
}

export interface ComplaintPatch {
  /** Editable record fields — a partial patch only touches the keys it contains. */
  customerId?: UUID | null;
  customerName?: string;
  message?: string;
  category?: ComplaintCategory;
  priority?: ComplaintPriority;
  status?: ComplaintStatus;
  assignedTo?: string | null;
  replyDraft?: string | null;
  resolutionNote?: string | null;
}

/* ------------------------------- Activity feed -------------------------------- */

export type ActivityEntityType =
  | 'invoice'
  | 'payment'
  | 'product'
  | 'stock'
  | 'pricing'
  | 'lead'
  | 'interaction'
  | 'complaint'
  | 'customer'
  | 'workspace';

export interface ActivityLog {
  id: UUID;
  workspaceId: UUID;
  actor: string;
  action: string;
  entityType: ActivityEntityType;
  entityId: UUID | null;
  summary: string;
  createdAt: string;
}

export interface ActivityInput {
  actor: string;
  action: string;
  entityType: ActivityEntityType;
  entityId?: UUID | null;
  summary: string;
}

/* --------------------------------- Repository --------------------------------- */

export interface DataClient {
  readonly mode: 'demo' | 'supabase';

  workspace: {
    get(): Promise<Workspace>;
    update(patch: Partial<Pick<Workspace, 'name' | 'currency' | 'allowNegativeStock'>>): Promise<Workspace>;
  };

  customers: {
    list(): Promise<Customer[]>;
    create(input: CustomerInput): Promise<Customer>;
    update(id: UUID, patch: Partial<CustomerInput>): Promise<Customer>;
    remove(id: UUID): Promise<void>;
  };

  invoices: {
    list(): Promise<InvoiceWithRelations[]>;
    get(id: UUID): Promise<InvoiceWithRelations>;
    create(input: InvoiceInput): Promise<InvoiceWithRelations>;
    update(id: UUID, patch: Partial<InvoiceInput>): Promise<InvoiceWithRelations>;
    remove(id: UUID): Promise<void>;
    markSent(id: UUID): Promise<InvoiceWithRelations>;
    addPayment(invoiceId: UUID, payment: PaymentInput): Promise<InvoiceWithRelations>;
    /** Undo a mistaken payment entry. The immutable trail is the activity log, not the payment row. */
    removePayment(invoiceId: UUID, paymentId: UUID): Promise<InvoiceWithRelations>;
  };

  products: {
    list(): Promise<Product[]>;
    create(input: ProductInput): Promise<Product>;
    update(id: UUID, patch: Partial<ProductInput>): Promise<Product>;
    remove(id: UUID): Promise<void>;
    adjustStock(input: StockAdjustmentInput): Promise<Product>;
  };

  movements: {
    list(productId?: UUID): Promise<StockMovement[]>;
  };

  scenarios: {
    list(): Promise<PricingScenario[]>;
    create(input: PricingScenarioInput): Promise<PricingScenario>;
    update(id: UUID, patch: Partial<PricingScenarioInput>): Promise<PricingScenario>;
    remove(id: UUID): Promise<void>;
  };

  leads: {
    list(): Promise<Lead[]>;
    create(input: LeadInput): Promise<Lead>;
    update(id: UUID, patch: Partial<LeadInput & { stage: LeadStage }>): Promise<Lead>;
    remove(id: UUID): Promise<void>;
  };

  interactions: {
    listByLead(leadId: UUID): Promise<LeadInteraction[]>;
    log(input: LeadInteractionInput): Promise<LeadInteraction>;
  };

  complaints: {
    list(): Promise<Complaint[]>;
    create(input: ComplaintInput): Promise<Complaint>;
    update(id: UUID, patch: ComplaintPatch): Promise<Complaint>;
    remove(id: UUID): Promise<void>;
  };

  activity: {
    list(limit?: number): Promise<ActivityLog[]>;
  };

  demo?: {
    reset(): Promise<void>;
  };
}

export interface SessionUser {
  id: UUID;
  email: string;
  name: string | null;
}
