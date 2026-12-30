import { z } from 'zod';

/** Zod schemas shared by React Hook Form across all modules. */

const optionalText = z.string().trim().max(500).optional().or(z.literal(''));

export const customerSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required.').max(120),
  phone: optionalText,
  email: z.string().trim().email('Enter a valid email.').optional().or(z.literal('')),
  company: optionalText,
  notes: optionalText,
});
export type CustomerFormValues = z.infer<typeof customerSchema>;

export const invoiceLineSchema = z.object({
  description: z.string().trim().min(1, 'Description is required.').max(200),
  quantity: z.coerce.number({ error: 'Enter a quantity.' })
    .positive('Quantity must be greater than zero.')
    .max(1_000_000, 'Quantity is too large.'),
  unitPrice: z.coerce.number({ error: 'Enter a unit price.' })
    .min(0, 'Unit price cannot be negative.')
    .max(999_999_999, 'Unit price is too large.'),
  /** Linked inventory product — '' means a custom (non-stock) line. */
  productId: z.string().max(64).optional(),
});

export const invoiceSchema = z
  .object({
    // Empty is allowed here so the "+ New customer" path can submit; the form checks that
    // either an existing customer is chosen or a new one is being created.
    customerId: z.string(),
    number: z.string().trim().min(1, 'Invoice number is required.').max(40),
    issueDate: z.string().min(1, 'Issue date is required.'),
    dueDate: z.string().min(1, 'Due date is required.'),
    discountType: z.enum(['none', 'percent', 'fixed']),
    discountValue: z.coerce.number().min(0, 'Discount cannot be negative.').max(100_000_000),
    taxType: z.enum(['none', 'percent', 'fixed']),
    taxValue: z.coerce.number().min(0, 'Tax cannot be negative.').max(100_000_000),
    taxLabel: z.string().trim().max(40),
    notes: optionalText,
    items: z.array(invoiceLineSchema).min(1, 'Add at least one line item.'),
  })
  .refine((data) => data.dueDate >= data.issueDate, {
    message: 'Due date must be on or after the issue date.',
    path: ['dueDate'],
  })
  .refine((data) => data.discountType !== 'percent' || data.discountValue <= 100, {
    message: 'A percentage discount cannot exceed 100%.',
    path: ['discountValue'],
  })
  .refine((data) => data.taxType !== 'percent' || data.taxValue <= 100, {
    message: 'A percentage tax cannot exceed 100%.',
    path: ['taxValue'],
  });
export type InvoiceFormValues = z.infer<typeof invoiceSchema>;
/** What the raw form fields submit before coercion (number fields arrive as text). */
export type InvoiceFormInput = z.input<typeof invoiceSchema>;

export const paymentSchema = z.object({
  amount: z.coerce.number({ error: 'Enter a payment amount.' })
    .positive('Payment must be greater than zero.'),
  paidAt: z.string().min(1, 'Payment date is required.'),
  method: z.enum(['cash', 'bank_transfer', 'mobile_payment', 'other']),
  note: optionalText,
});
export type PaymentFormValues = z.infer<typeof paymentSchema>;

export const productSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required.').max(120),
  sku: z.string().trim().min(1, 'SKU is required.').max(40),
  category: z.string().trim().min(1, 'Category is required.').max(60),
  description: optionalText,
  // Negative stock is valid when the workspace allows it; the form enforces the policy.
  currentStock: z.coerce.number({ error: 'Enter stock quantity.' })
    .min(-1_000_000, 'Stock is too far below zero.')
    .max(1_000_000_0),
  reorderLevel: z.coerce.number({ error: 'Enter reorder level.' })
    .min(0, 'Reorder level cannot be negative.')
    .max(1_000_000_0),
  unitCost: z.coerce.number({ error: 'Enter unit cost.' }).min(0, 'Cost cannot be negative.'),
  sellingPrice: z.coerce.number({ error: 'Enter selling price.' }).min(0, 'Price cannot be negative.'),
  unitLabel: z.string().trim().min(1, 'Unit label is required (pcs, kg, box…).').max(16),
});
export type ProductFormValues = z.infer<typeof productSchema>;
export type ProductFormInput = z.input<typeof productSchema>;

export const stockAdjustSchema = z.object({
  direction: z.enum(['in', 'out']),
  quantity: z.coerce.number({ error: 'Enter a quantity.' })
    .positive('Quantity must be greater than zero.')
    .max(1_000_000_0),
  reason: z.enum(['stock_in', 'stock_out', 'adjustment', 'wastage', 'return']),
  note: optionalText,
});
export type StockAdjustFormValues = z.infer<typeof stockAdjustSchema>;

export const pricingScenarioSchema = z.object({
  name: z.string().trim().min(1, 'Give the scenario a name.').max(80),
  productName: z.string().trim().min(1, 'Product/service name is required.').max(120),
  unitVariableCost: z.coerce.number({ error: 'Enter unit variable cost.' })
    .min(0, 'Cost cannot be negative.'),
  fixedCosts: z.coerce.number({ error: 'Enter fixed costs.' })
    .min(0, 'Fixed costs cannot be negative.'),
  targetMarginPct: z.coerce.number({ error: 'Enter a margin.' })
    .min(0, 'Margin cannot be negative.')
    .max(99.99, 'Margin must be below 100%.'),
  plannedVolume: z.coerce.number({ error: 'Enter a volume.' })
    .min(0, 'Volume cannot be negative.')
    .optional(),
});
export type PricingFormValues = z.infer<typeof pricingScenarioSchema>;

export const leadSchema = z.object({
  name: z.string().trim().min(1, 'Lead name is required.').max(120),
  business: optionalText,
  contactDetail: z.string().trim().min(1, 'Add a phone, email or other contact.').max(200),
  source: z.enum(['facebook', 'website', 'referral', 'walk_in', 'other']),
  potentialValue: z.coerce.number().min(0, 'Value cannot be negative.').optional(),
  stage: z.enum(['new', 'contacted', 'qualified', 'proposal', 'won', 'lost']),
  notes: optionalText,
  nextFollowUpDate: z.string().optional().or(z.literal('')),
});
export type LeadFormValues = z.infer<typeof leadSchema>;
export type LeadFormInput = z.input<typeof leadSchema>;

export const interactionSchema = z.object({
  type: z.enum(['call', 'message', 'meeting', 'email', 'other']),
  note: z.string().trim().min(1, 'Add a short note about what happened.').max(500),
  nextFollowUpDate: z.string().optional().or(z.literal('')),
});
export type InteractionFormValues = z.infer<typeof interactionSchema>;

export const complaintSchema = z
  .object({
    customerId: z.string().optional().or(z.literal('')),
    customerName: z.string().trim().max(120),
    message: z.string().trim().min(3, 'Paste or write the customer message.').max(2000),
    assignedTo: optionalText,
  })
  .superRefine((val, ctx) => {
    // A linked customer already identifies the person — the disabled name input
    // must never block saving (the data layer records the linked customer's name).
    if (!val.customerId && val.customerName.length < 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['customerName'],
        message: 'Customer name is required.',
      });
    }
  });
export type ComplaintFormValues = z.infer<typeof complaintSchema>;
export type ComplaintFormInput = z.input<typeof complaintSchema>;

export const workspaceSchema = z.object({
  name: z.string().trim().min(1, 'Workspace name is required.').max(80),
  currency: z.enum(['BDT', 'USD', 'EUR', 'GBP', 'INR']),
  allowNegativeStock: z.boolean(),
});
export type WorkspaceFormValues = z.infer<typeof workspaceSchema>;

export const authSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  name: z.string().trim().max(80).optional().or(z.literal('')),
});
export type AuthFormValues = z.infer<typeof authSchema>;
