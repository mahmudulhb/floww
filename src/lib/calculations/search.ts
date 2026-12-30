import type { Complaint, Customer, InvoiceWithRelations, Lead, Product } from '@/types';
import { matchesQuery } from '@/lib/utils';

/** Grouped global search over in-memory workspace records. */
export interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  route: string;
  type: 'customer' | 'invoice' | 'product' | 'lead' | 'complaint';
}

export interface SearchResults {
  customers: SearchResultItem[];
  invoices: SearchResultItem[];
  products: SearchResultItem[];
  leads: SearchResultItem[];
  complaints: SearchResultItem[];
  total: number;
}

const EMPTY: SearchResults = { customers: [], invoices: [], products: [], leads: [], complaints: [], total: 0 };

const LIMIT_PER_GROUP = 6;

export function globalSearch(params: {
  query: string;
  customers: readonly Customer[];
  invoices: readonly InvoiceWithRelations[];
  products: readonly Product[];
  leads: readonly Lead[];
  complaints: readonly Complaint[];
}): SearchResults {
  const q = params.query.trim();
  if (q.length === 0) return EMPTY;

  const customers = params.customers
    .filter((c) => matchesQuery(c.name, q) || matchesQuery(c.phone, q) || matchesQuery(c.email, q) || matchesQuery(c.company, q))
    .slice(0, LIMIT_PER_GROUP)
    .map<SearchResultItem>((c) => ({
      id: c.id,
      title: c.name,
      subtitle: [c.company, c.phone].filter(Boolean).join(' · ') || 'Customer',
      route: `/customers?tab=customers&customer=${c.id}`,
      type: 'customer',
    }));

  const invoices = params.invoices
    .filter((inv) => matchesQuery(inv.number, q) || matchesQuery(customerNameOf(params.customers, inv.customerId), q))
    .slice(0, LIMIT_PER_GROUP)
    .map<SearchResultItem>((inv) => ({
      id: inv.id,
      title: inv.number,
      subtitle: customerNameOf(params.customers, inv.customerId),
      route: `/cash-flow?invoice=${inv.id}`,
      type: 'invoice',
    }));

  const products = params.products
    .filter((p) => matchesQuery(p.name, q) || matchesQuery(p.sku, q) || matchesQuery(p.category, q))
    .slice(0, LIMIT_PER_GROUP)
    .map<SearchResultItem>((p) => ({
      id: p.id,
      title: p.name,
      subtitle: `${p.sku} · ${p.category}`,
      route: `/inventory?product=${p.id}`,
      type: 'product',
    }));

  const leads = params.leads
    .filter((l) => matchesQuery(l.name, q) || matchesQuery(l.business, q) || matchesQuery(l.contactDetail, q))
    .slice(0, LIMIT_PER_GROUP)
    .map<SearchResultItem>((l) => ({
      id: l.id,
      title: l.name,
      subtitle: l.business ? `${l.business} · ${l.contactDetail}` : l.contactDetail,
      route: `/sales?lead=${l.id}`,
      type: 'lead',
    }));

  const complaints = params.complaints
    .filter((c) => matchesQuery(c.customerName, q) || matchesQuery(c.message, q))
    .slice(0, LIMIT_PER_GROUP)
    .map<SearchResultItem>((c) => ({
      id: c.id,
      title: c.customerName,
      subtitle: c.message.length > 64 ? `${c.message.slice(0, 64)}…` : c.message,
      route: `/customers?complaint=${c.id}`,
      type: 'complaint',
    }));

  return {
    customers,
    invoices,
    products,
    leads,
    complaints,
    total: customers.length + invoices.length + products.length + leads.length + complaints.length,
  };
}

function customerNameOf(customers: readonly Customer[], id: string): string {
  return customers.find((c) => c.id === id)?.name ?? 'Unknown customer';
}
