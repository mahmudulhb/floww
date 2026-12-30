import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Customer, InvoiceWithRelations } from '@/types';
import { InvoicePrintDocument } from '@/features/cash-flow/invoice-print-document';

/**
 * The printed invoice is a customer-facing document: the letterhead shows the
 * business name only — no internal app labels ("Business · BDT") underneath,
 * which the customer has no reason to ever see.
 */

const invoice: InvoiceWithRelations = {
  id: 'inv-1',
  workspaceId: 'ws-1',
  number: 'INV-2026-001',
  customerId: 'cus-1',
  issueDate: '2026-12-01',
  dueDate: '2026-12-15',
  baseStatus: 'sent',
  discountType: 'none',
  discountValue: 0,
  taxType: 'none',
  taxValue: 0,
  taxLabel: '',
  notes: null,
  sentAt: '2026-12-01',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  items: [
    {
      id: 'it-1',
      workspaceId: 'ws-1',
      invoiceId: 'inv-1',
      description: 'Jute tote bag',
      quantity: 2,
      unitPrice: 250000,
      productId: null,
    },
  ],
  payments: [],
};

const customer: Customer = {
  id: 'cus-1',
  workspaceId: 'ws-1',
  name: 'Rahim Uddin',
  company: 'Uddin Traders',
  phone: '+8801700000000',
  email: 'rahim@uddin.example',
  notes: null,
  createdAt: '2026-11-01T10:00:00Z',
  updatedAt: '2026-11-01T10:00:00Z',
};

describe('InvoicePrintDocument letterhead', () => {
  it('shows the business name with no app label underneath it', () => {
    render(
      <InvoicePrintDocument
        invoice={invoice}
        customer={customer}
        currency="BDT"
        businessName="Nokshi Craft House"
      />,
    );
    expect(screen.getByText('Nokshi Craft House')).toBeInTheDocument();
    expect(screen.queryByText(/Business ·/i)).not.toBeInTheDocument();
    // The currency code is never spelled out as a label — amounts carry it (৳).
    expect(screen.queryByText(/^BDT$/)).not.toBeInTheDocument();
  });

  it('falls back to Floww only when no business name is available', () => {
    render(<InvoicePrintDocument invoice={invoice} customer={customer} currency="BDT" />);
    expect(screen.getByText('Floww')).toBeInTheDocument();
    expect(screen.queryByText(/Business ·/i)).not.toBeInTheDocument();
  });
});
