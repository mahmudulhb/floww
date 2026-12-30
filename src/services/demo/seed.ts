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
import { uid } from '@/lib/utils';
import { todayISO, addDaysISO, toLocalDateISO } from '@/lib/date';
import { computeInvoiceTotals } from '@/lib/calculations/invoice';
import { classifyMessage } from '@/lib/calculations/complaints';

/**
 * Demo seed data — a fictional Dhaka-based home-décor shop, "Nokshi Craft House".
 *
 * All dates are generated relative to "today" at seed time, so overdue invoices and
 * due-today follow-ups are always live. Invoice totals are computed with the same
 * pure functions the app uses, and full payments equal the computed total, so every
 * displayed balance is internally consistent.
 */

export interface DemoData {
  workspace: Workspace;
  customers: Customer[];
  invoices: Invoice[];
  invoiceItems: InvoiceItem[];
  invoicePayments: InvoicePayment[];
  products: Product[];
  stockMovements: StockMovement[];
  pricingScenarios: PricingScenario[];
  leads: Lead[];
  leadInteractions: LeadInteraction[];
  complaints: Complaint[];
  activityLogs: ActivityLog[];
}

export function buildDemoSeed(): DemoData {
  const wsId = uid();
  const now = new Date();
  const iso = (dayOffset: number, hour = 10, minute = 0): string => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hour, minute, 0);
    return new Date(d.getTime() - new Date().getTimezoneOffset() * 60_000).toISOString();
  };
  const day = (offset: number): string => addDaysISO(todayISO(), offset);

  const workspace: Workspace = {
    id: wsId,
    name: 'Nokshi Craft House',
    currency: 'BDT',
    allowNegativeStock: false,
    createdAt: iso(-120),
    updatedAt: iso(-10),
  };

  const mkCustomer = (
    id: string,
    name: string,
    phone: string | null,
    email: string | null,
    company: string | null,
    notes: string | null,
    createdOffset: number,
  ): Customer => ({
    id,
    workspaceId: wsId,
    name,
    phone,
    email,
    company,
    notes,
    createdAt: iso(createdOffset, 9),
    updatedAt: iso(createdOffset, 9),
  });

  const c1 = mkCustomer('c-raha', 'Rahima Begum', '01712-456789', 'rahima.begum@example.com', "Rahima's Home & Living", 'Repeat buyer — buys textiles in bulk every season.', -110);
  const c2 = mkCustomer('c-tanvir', 'Tanvir Ahmed', '01819-223344', 'tanvir@tanvirinteriors.example', 'Tanvir Interiors', 'Interior design studio, orders for client projects.', -95);
  const c3 = mkCustomer('c-nadia', 'Nadia Islam', '01615-889900', 'nadia.islam@example.com', null, 'Online buyer, prefers bKash payments.', -70);
  const c4 = mkCustomer('c-sabuj', 'Sabuj Chandra Das', '01922-445566', 'sabuj.das@example.com', 'Das Handicrafts', 'Wholesale reseller in Chattogram.', -60);
  const c5 = mkCustomer('c-farhan', 'Farhan Kabir', '01777-123456', 'farhan.kabir@example.com', 'Kabir Lifestyle Store', null, -45);
  const c6 = mkCustomer('c-ayesha', 'Ayesha Siddiqua', '01533-987654', 'ayesha.s@example.com', null, null, -30);
  const customers = [c1, c2, c3, c4, c5, c6];

  const mkProduct = (
    id: string,
    name: string,
    sku: string,
    category: string,
    currentStock: number,
    reorderLevel: number,
    unitCost: number,
    sellingPrice: number,
    unitLabel: string,
    description: string | null,
  ): Product => ({
    id,
    workspaceId: wsId,
    name,
    sku,
    category,
    description,
    currentStock,
    reorderLevel,
    unitCost,
    sellingPrice,
    unitLabel,
    archived: false,
    createdAt: iso(-100, 9),
    updatedAt: iso(-10, 9),
  });

  const p1 = mkProduct('p-kantha', 'Nakshi Kantha Throw', 'NKT-001', 'Textiles', 42, 15, 85000, 145000, 'pcs', 'Hand-stitched kantha throw, 150×200 cm.');
  const p2 = mkProduct('p-jute', 'Jute Table Runner', 'JTR-014', 'Tableware', 8, 10, 22000, 48000, 'pcs', 'Braided natural jute runner, 35×140 cm.');
  const p3 = mkProduct('p-planter', 'Terracotta Planter Set', 'TPS-102', 'Decor', 0, 12, 35000, 78000, 'set', 'Set of three glazed terracotta planters.');
  const p4 = mkProduct('p-pati', 'Shital Pati Floor Mat', 'SPM-020', 'Textiles', 25, 10, 64000, 125000, 'pcs', 'Cool woven mat, 180×90 cm.');
  const p5 = mkProduct('p-candle', 'Brass Candle Stand Pair', 'BCS-031', 'Metalware', 5, 8, 110000, 210000, 'pair', 'Hand-cast brass stands, 24 cm tall.');
  const p6 = mkProduct('p-bowl', 'Wooden Serving Bowl', 'WSB-045', 'Kitchen', 60, 20, 18000, 42000, 'pcs', 'Mango-wood bowl, food-safe finish.');
  const p7 = mkProduct('p-cushion', 'Block-print Cushion Cover', 'BCC-052', 'Textiles', 90, 30, 15000, 35000, 'pcs', 'Cotton cover, 45×45 cm, indigo print.');
  const p8 = mkProduct('p-kansa', 'Kansa Dinner Plate', 'KDP-063', 'Kitchen', 3, 10, 52000, 99000, 'pcs', 'Traditional bronze alloy plate, 26 cm.');
  const p9 = mkProduct('p-scarf', 'Dhakai Muslin Scarf', 'DMS-077', 'Apparel', 18, 10, 90000, 180000, 'pcs', 'Hand-woven muslin, 200×55 cm.');
  const p10 = mkProduct('p-lamp', 'Coconut Shell Lamp', 'CSL-081', 'Decor', 0, 6, 78000, 160000, 'pcs', 'Table lamp from polished coconut shell.');
  const products = [p1, p2, p3, p4, p5, p6, p7, p8, p9, p10];

  const mkInvoiceBase = (
    id: string,
    number: string,
    customerId: string,
    issueOffset: number,
    dueOffset: number,
    baseStatus: Invoice['baseStatus'],
    opts: { discountType?: Invoice['discountType']; discountValue?: number; taxType?: Invoice['taxType']; taxValue?: number; taxLabel?: string } = {},
  ): Invoice => ({
    id,
    workspaceId: wsId,
    number,
    customerId,
    issueDate: day(issueOffset),
    dueDate: day(dueOffset),
    baseStatus,
    discountType: opts.discountType ?? 'none',
    discountValue: opts.discountValue ?? 0,
    taxType: opts.taxType ?? 'none',
    taxValue: opts.taxValue ?? 0,
    taxLabel: opts.taxLabel ?? '',
    notes: null,
    sentAt: baseStatus === 'sent' ? iso(issueOffset, 11) : null,
    createdAt: iso(issueOffset, 10),
    updatedAt: iso(Math.min(0, dueOffset), 12),
  });

  const mkItem = (id: string, invoiceId: string, product: Product, quantity: number, description?: string): InvoiceItem => ({
    id,
    workspaceId: wsId,
    invoiceId,
    description: description ?? `${product.name} (${product.sku})`,
    quantity,
    unitPrice: product.sellingPrice,
    productId: product.id,
  });

  const inv1 = mkInvoiceBase('i-001', 'INV-2026-001', c1.id, -45, -30, 'sent');
  const inv2 = mkInvoiceBase('i-002', 'INV-2026-002', c2.id, -40, -25, 'sent', { discountType: 'percent', discountValue: 5 });
  const inv3 = mkInvoiceBase('i-003', 'INV-2026-003', c3.id, -20, -5, 'sent');
  const inv4 = mkInvoiceBase('i-004', 'INV-2026-004', c4.id, -12, 3, 'sent');
  const inv5 = mkInvoiceBase('i-005', 'INV-2026-005', c5.id, -9, 21, 'sent', { taxType: 'percent', taxValue: 7.5, taxLabel: 'VAT' });
  const inv6 = mkInvoiceBase('i-006', 'INV-2026-006', c6.id, -7, 14, 'sent');
  const inv7 = mkInvoiceBase('i-007', 'INV-2026-007', c1.id, -2, 28, 'sent');
  const inv8 = mkInvoiceBase('i-008', 'INV-2026-008', c2.id, -1, 30, 'draft');
  const invoices = [inv1, inv2, inv3, inv4, inv5, inv6, inv7, inv8];

  const invoiceItems: InvoiceItem[] = [
    mkItem('it-1a', inv1.id, p7, 20),
    mkItem('it-1b', inv1.id, p6, 10),
    mkItem('it-2a', inv2.id, p1, 15),
    mkItem('it-2b', inv2.id, p4, 5),
    mkItem('it-3a', inv3.id, p9, 2),
    mkItem('it-3b', inv3.id, p2, 4),
    mkItem('it-4a', inv4.id, p5, 3),
    mkItem('it-4b', inv4.id, p10, 2),
    mkItem('it-5a', inv5.id, p7, 30),
    mkItem('it-6a', inv6.id, p2, 6),
    mkItem('it-6b', inv6.id, p8, 2),
    mkItem('it-7a', inv7.id, p1, 6),
    mkItem('it-8a', inv8.id, p9, 4),
  ];

  // Payments are derived from the same totals function the app uses → balances always match.
  const mkPayment = (id: string, invoiceId: string, amount: number, paidOffset: number, method: InvoicePayment['method'], note: string | null): InvoicePayment => ({
    id,
    workspaceId: wsId,
    invoiceId,
    amount,
    paidAt: day(paidOffset),
    method,
    note,
    createdAt: iso(paidOffset, 14),
  });

  const totals1 = computeInvoiceTotals({ items: invoiceItems.filter((it) => it.invoiceId === inv1.id), discountType: inv1.discountType, discountValue: inv1.discountValue, taxType: inv1.taxType, taxValue: inv1.taxValue });
  const totals2 = computeInvoiceTotals({ items: invoiceItems.filter((it) => it.invoiceId === inv2.id), discountType: inv2.discountType, discountValue: inv2.discountValue, taxType: inv2.taxType, taxValue: inv2.taxValue });
  const totals3 = computeInvoiceTotals({ items: invoiceItems.filter((it) => it.invoiceId === inv3.id), discountType: inv3.discountType, discountValue: inv3.discountValue, taxType: inv3.taxType, taxValue: inv3.taxValue });
  const totals5 = computeInvoiceTotals({ items: invoiceItems.filter((it) => it.invoiceId === inv5.id), discountType: inv5.discountType, discountValue: inv5.discountValue, taxType: inv5.taxType, taxValue: inv5.taxValue });
  const totals6 = computeInvoiceTotals({ items: invoiceItems.filter((it) => it.invoiceId === inv6.id), discountType: inv6.discountType, discountValue: inv6.discountValue, taxType: inv6.taxType, taxValue: inv6.taxValue });

  const invoicePayments: InvoicePayment[] = [
    mkPayment('pm-1', inv1.id, totals1.total, -38, 'bank_transfer', 'Full payment received.'),
    mkPayment('pm-2', inv2.id, Math.round(totals2.total * 0.45), -33, 'cash', 'Advance payment on delivery of first batch.'),
    mkPayment('pm-3', inv5.id, totals5.total, -2, 'mobile_payment', 'bKash merchant payment.'),
    mkPayment('pm-4', inv6.id, Math.min(25000, totals6.total - 1), -1, 'cash', 'Part payment, rest promised next week.'),
  ];
  void totals3; // overdue — intentionally no payments

  const stockMovements: StockMovement[] = [
    ...products.map((p, i) => {
      // Opening stock: current stock minus later adjustments (jute runner sold 30, bowls topped up +24)
      let opening = p.currentStock;
      if (p.id === 'p-jute') opening += 30;
      if (p.id === 'p-bowl') opening -= 24;
      return {
        id: `mv-init-${i}`,
        workspaceId: wsId,
        productId: p.id,
        delta: opening,
        reason: 'initial' as const,
        note: 'Opening stock when Floww was set up.',
        createdAt: iso(-100 + i, 9),
      };
    }),
    { id: 'mv-1', workspaceId: wsId, productId: 'p-jute', delta: -30, reason: 'stock_out' as const, note: 'Wholesale order for Das Handicrafts.', createdAt: iso(-3, 16) },
    { id: 'mv-2', workspaceId: wsId, productId: 'p-bowl', delta: 24, reason: 'stock_in' as const, note: 'New batch from Tangail workshop.', createdAt: iso(-5, 11) },
  ];

  const mkScenario = (
    id: string,
    name: string,
    productName: string,
    unitVariableCost: number,
    fixedCosts: number,
    targetMarginPct: number,
    plannedVolume: number | null,
    createdOffset: number,
  ): PricingScenario => ({
    id,
    workspaceId: wsId,
    name,
    productName,
    unitVariableCost,
    fixedCosts,
    targetMarginPct,
    plannedVolume,
    createdAt: iso(createdOffset, 15),
    updatedAt: iso(createdOffset, 15),
  });

  const pricingScenarios: PricingScenario[] = [
    mkScenario('ps-1', 'Jute runner — online price', 'Jute Table Runner (online)', 22000, 1200000, 30, 200, -20),
    mkScenario('ps-2', 'Cushion cover — wholesale', 'Block-print Cushion Cover (wholesale)', 15000, 2500000, 25, 500, -14),
    mkScenario('ps-3', 'Planter — festive season price', 'Terracotta Planter Set (festive)', 35000, 800000, 40, 120, -6),
  ];

  const mkLead = (
    id: string,
    name: string,
    business: string | null,
    contactDetail: string,
    source: Lead['source'],
    potentialValue: number | null,
    stage: Lead['stage'],
    nextFollowUpDate: string | null,
    lastContactedAt: string | null,
    notes: string | null,
    createdOffset: number,
  ): Lead => ({
    id,
    workspaceId: wsId,
    name,
    business,
    contactDetail,
    source,
    potentialValue,
    stage,
    notes,
    nextFollowUpDate,
    lastContactedAt,
    createdAt: iso(createdOffset, 12),
    updatedAt: iso(Math.min(createdOffset, 0), 12),
  });

  const leads: Lead[] = [
    mkLead('l-1', 'Shakil Hossain', 'Shakil Events', '01712-999888', 'facebook', 2500000, 'new', day(-2), null, 'Wants 60 gift hampers for a corporate event in January.', -18),
    mkLead('l-2', 'Mita Rahman', null, '01522-334455', 'referral', 1200000, 'contacted', day(0), iso(-7, 15), 'Referred by Rahima Begum. Interested in wedding return-gift sets.', -12),
    mkLead('l-3', 'Imran Chowdhury', 'Chowdhury Gifts', '01811-555999', 'website', 3500000, 'qualified', day(3), iso(-4, 13), 'Requested the full catalogue and wholesale price list.', -22),
    mkLead('l-4', 'Priya Saha', null, '01733-220011', 'walk_in', 800000, 'new', null, null, 'Visited the store, took a card. Curious about custom kantha.', -5),
    mkLead('l-5', 'Rafiqul Islam', 'Rafiq Traders', '01911-667788', 'referral', 6000000, 'proposal', day(1), iso(-3, 17), 'Sent a wholesale proposal for 300 jute runners + cushion covers.', -30),
    mkLead('l-6', 'Nusrat Jahan', null, '01677-889911', 'other', 1500000, 'won', null, iso(-5, 16), 'Confirmed first order via Instagram DM. Paid advance.', -35),
    mkLead('l-7', 'Kamal Uddin', 'Kamal Store', '01799-112233', 'facebook', 2200000, 'lost', null, iso(-12, 12), 'Went with a cheaper supplier. Check back before Eid.', -40),
  ];

  const leadInteractions: LeadInteraction[] = [
    { id: 'li-1', workspaceId: wsId, leadId: 'l-1', type: 'message', note: 'Sent the gift-hamper catalogue and indicative price list on Messenger.', nextFollowUpDate: day(-2), createdAt: iso(-18, 12) },
    { id: 'li-2', workspaceId: wsId, leadId: 'l-2', type: 'call', note: 'First call. She wants 100 return-gift sets under ৳1,200 each.', nextFollowUpDate: day(0), createdAt: iso(-7, 15) },
    { id: 'li-3', workspaceId: wsId, leadId: 'l-3', type: 'email', note: 'Emailed catalogue + wholesale price list.', nextFollowUpDate: day(3), createdAt: iso(-4, 13) },
    { id: 'li-4', workspaceId: wsId, leadId: 'l-5', type: 'meeting', note: 'Presented wholesale proposal at his store in Gazipur.', nextFollowUpDate: day(1), createdAt: iso(-3, 17) },
    { id: 'li-5', workspaceId: wsId, leadId: 'l-6', type: 'call', note: 'Order confirmed — 40 muslin scarves, advance received.', nextFollowUpDate: null, createdAt: iso(-5, 16) },
    { id: 'li-6', workspaceId: wsId, leadId: 'l-7', type: 'call', note: 'He chose another supplier on price. Follow up before Eid season.', nextFollowUpDate: null, createdAt: iso(-12, 12) },
  ];

  const mkComplaint = (
    id: string,
    customer: Customer | null,
    customerName: string,
    message: string,
    status: Complaint['status'],
    createdOffset: number,
    overrides: Partial<Complaint> = {},
  ): Complaint => {
    const cls = classifyMessage(message);
    return {
      id,
      workspaceId: wsId,
      customerId: customer?.id ?? null,
      customerName,
      message,
      category: cls.category,
      priority: cls.priority,
      status,
      assignedTo: null,
      flagged: cls.flagged,
      matchedRules: cls.matchedRules,
      replyDraft: overrides.replyDraft ?? null,
      resolutionNote: overrides.resolutionNote ?? null,
      createdAt: iso(createdOffset, 8),
      updatedAt: iso(createdOffset + 1, 8),
      ...overrides,
    };
  };

  const complaints: Complaint[] = [
    mkComplaint('cm-1', c3, c3.name, 'I paid three days ago but my order still has not arrived. This is really frustrating.', 'new', -1, { priority: 'high' }),
    mkComplaint('cm-2', c1, c1.name, 'The two block-print cushion covers I received are torn and the print is smudged. Very poor quality compared to the last batch.', 'in_progress', -3, { assignedTo: 'Nusrat (floor)' }),
    mkComplaint('cm-3', c5, c5.name, 'I sent the bKash payment last week but you still have not confirmed my order or sent a receipt.', 'waiting_customer', -4, { priority: 'high' }),
    mkComplaint('cm-4', c6, c6.name, 'The parcel was delivered to the wrong address and nobody is responding on the phone. Please help urgently.', 'new', 0, { priority: 'urgent' }),
    mkComplaint('cm-5', c4, c4.name, 'Loved the new jute runners! Do you plan to add larger sizes for café tables?', 'new', -6, { flagged: false, category: 'other', priority: 'low', matchedRules: [] }),
    mkComplaint('cm-6', c2, c2.name, 'One kansa dinner plate arrived cracked — I need a replacement or a refund please.', 'resolved', -10, {
      priority: 'normal',
      status: 'resolved',
      resolutionNote: 'Replacement plate dispatched with next courier run; cracked plate return logged.',
      replyDraft: 'Dear Tanvir,\n\nWe are truly sorry the dinner plate arrived cracked. A replacement has been dispatched and will reach you within two days. No return cost is needed — our courier will collect the damaged plate when delivering the replacement.\n\nOnce again, we apologise for the inconvenience.\n\n— Nokshi Craft House',
    }),
    mkComplaint('cm-7', null, 'Shakil Hossain', 'Called twice last week about the bulk order and got no reply. This is disappointing service.', 'new', -2),
  ];

  const activityLogs: ActivityLog[] = [
    { id: 'al-1', workspaceId: wsId, actor: 'Owner', action: 'invoice.created', entityType: 'invoice', entityId: inv3.id, summary: 'Invoice INV-2026-003 created for Nadia Islam', createdAt: iso(-20, 10) },
    { id: 'al-2', workspaceId: wsId, actor: 'Owner', action: 'payment.recorded', entityType: 'payment', entityId: inv1.id, summary: 'Payment recorded for INV-2026-001 (paid in full)', createdAt: iso(-38, 14) },
    { id: 'al-3', workspaceId: wsId, actor: 'Owner', action: 'stock.adjusted', entityType: 'stock', entityId: 'p-jute', summary: 'Stock out: 30 pcs Jute Table Runner (wholesale order)', createdAt: iso(-3, 16) },
    { id: 'al-4', workspaceId: wsId, actor: 'Owner', action: 'stock.adjusted', entityType: 'stock', entityId: 'p-bowl', summary: 'Stock in: 24 pcs Wooden Serving Bowl (new batch)', createdAt: iso(-5, 11) },
    { id: 'al-5', workspaceId: wsId, actor: 'Owner', action: 'lead.stage_changed', entityType: 'lead', entityId: 'l-6', summary: 'Lead Nusrat Jahan marked as Deal completed', createdAt: iso(-5, 16) },
    { id: 'al-6', workspaceId: wsId, actor: 'Owner', action: 'interaction.logged', entityType: 'interaction', entityId: 'l-5', summary: 'Meeting logged with Rafiqul Islam', createdAt: iso(-3, 17) },
    { id: 'al-7', workspaceId: wsId, actor: 'Owner', action: 'complaint.created', entityType: 'complaint', entityId: 'cm-1', summary: 'Complaint from Nadia Islam (Delivery)', createdAt: iso(-1, 8) },
    { id: 'al-8', workspaceId: wsId, actor: 'Owner', action: 'complaint.resolved', entityType: 'complaint', entityId: 'cm-6', summary: 'Complaint from Tanvir Ahmed resolved', createdAt: iso(-8, 8) },
    { id: 'al-9', workspaceId: wsId, actor: 'Owner', action: 'pricing.saved', entityType: 'pricing', entityId: 'ps-1', summary: 'Pricing scenario saved: Jute runner — online price', createdAt: iso(-20, 15) },
    { id: 'al-10', workspaceId: wsId, actor: 'Owner', action: 'invoice.created', entityType: 'invoice', entityId: inv8.id, summary: 'Draft invoice INV-2026-008 created for Tanvir Interiors', createdAt: iso(-1, 10) },
  ];

  // Touching to keep referenced customers list honest
  void [c1, c2, c3, c4, c5, c6];

  return {
    workspace,
    customers,
    invoices,
    invoiceItems,
    invoicePayments,
    products,
    stockMovements,
    pricingScenarios,
    leads,
    leadInteractions,
    complaints,
    activityLogs,
  };
}

export function demoSeededAtISO(): string {
  return toLocalDateISO(new Date());
}
