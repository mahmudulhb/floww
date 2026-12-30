import { useMemo } from 'react';
import type { CurrencyCode, Customer, DerivedInvoiceStatus, InvoiceWithRelations } from '@/types';
import {
  computeInvoiceTotals,
  totalPaid,
  amountDue,
  derivedStatusOf,
  PAYMENT_METHOD_LABELS,
  DERIVED_STATUS_LABELS,
} from '@/lib/calculations/invoice';
import { amountInWordsMinor } from '@/lib/calculations/amountWords';
import { formatCurrency } from '@/lib/formatters/currency';
import { formatDate, formatDateTime, daysFromToday, todayISO } from '@/lib/date';
import { cn } from '@/lib/utils';

/**
 * The printed invoice: a standalone A4 document, deliberately styled apart from
 * the app UI (black on white, print-safe tints, no screen chrome). Rendered in
 * two places from the same markup:
 *  - the print-preview overlay (visible on screen), and
 *  - a hidden portal instance that is the ONLY thing the print stylesheet shows.
 *
 * Styling lives in global.css under `.inv-sheet` so the document owns its
 * typography precisely and prints identically everywhere.
 */

const STATUS_BADGE_CLASSES: Record<DerivedInvoiceStatus, string> = {
  draft: 'inv-badge inv-badge-gray',
  unpaid: 'inv-badge inv-badge-amber',
  partial: 'inv-badge inv-badge-amber',
  paid: 'inv-badge inv-badge-green',
  overdue: 'inv-badge inv-badge-red',
};

export function InvoicePrintDocument({
  invoice,
  customer,
  currency,
  businessName = '',
}: {
  invoice: InvoiceWithRelations;
  customer?: Customer;
  currency: CurrencyCode;
  businessName?: string;
}) {
  const totals = useMemo(() => computeInvoiceTotals(invoice), [invoice]);
  const paid = useMemo(() => totalPaid(invoice.payments), [invoice.payments]);
  const due = amountDue(totals.total, paid);
  const status = derivedStatusOf(invoice, invoice.payments, todayISO());
  const today = todayISO();
  const daysLate = status === 'overdue' ? -daysFromToday(invoice.dueDate, today) : 0;
  const amountWords = amountInWordsMinor(totals.total, currency);
  const generatedAt = formatDateTime(new Date().toISOString());

  return (
    <article className="inv-sheet" aria-label={`Invoice document ${invoice.number}`}>
      {/* Letterhead */}
      <header className="inv-head">
        <div className="inv-head-left">
          <p className="inv-business">{businessName || 'Floww'}</p>
          <p className="inv-business-sub">Business · {currency}</p>
        </div>
        <div className="inv-head-right">
          <p className="inv-title">INVOICE</p>
          <p className="inv-number">{invoice.number}</p>
          <p className={STATUS_BADGE_CLASSES[status]}>
            {DERIVED_STATUS_LABELS[status]}
            {status === 'overdue' && daysLate > 0 ? ` · ${daysLate} ${daysLate === 1 ? 'day' : 'days'} late` : ''}
          </p>
        </div>
      </header>

      {/* Meta: billed to + key dates + balance */}
      <section className="inv-meta">
        <div>
          <p className="inv-label">Billed to</p>
          <p className="inv-to-name">{customer?.name ?? 'Unknown customer'}</p>
          {customer?.company && <p className="inv-to-line">{customer.company}</p>}
          {customer?.phone && <p className="inv-to-line">{customer.phone}</p>}
          {customer?.email && <p className="inv-to-line">{customer.email}</p>}
        </div>
        <div className="inv-meta-right">
          <div className="inv-meta-row">
            <span className="inv-label">Issue date</span>
            <span className="inv-meta-value">{formatDate(invoice.issueDate)}</span>
          </div>
          <div className="inv-meta-row">
            <span className="inv-label">Due date</span>
            <span className="inv-meta-value">{formatDate(invoice.dueDate)}</span>
          </div>
          <div className="inv-meta-row inv-meta-balance">
            <span className="inv-label">Balance due</span>
            <span className={cn('inv-balance', due === 0 && 'inv-balance-paid')}>{formatCurrency(due, currency)}</span>
          </div>
        </div>
      </section>

      {/* Line items */}
      <table className="inv-items">
        <thead>
          <tr>
            <th className="inv-th inv-col-n">#</th>
            <th className="inv-th inv-col-desc">Description</th>
            <th className="inv-th inv-col-num">Qty</th>
            <th className="inv-th inv-col-num">Unit price</th>
            <th className="inv-th inv-col-num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item, index) => (
            <tr key={item.id}>
              <td className="inv-td inv-col-n">{index + 1}</td>
              <td className="inv-td inv-col-desc">{item.description}</td>
              <td className="inv-td inv-col-num">{item.quantity}</td>
              <td className="inv-td inv-col-num">{formatCurrency(item.unitPrice, currency)}</td>
              <td className="inv-td inv-col-num inv-strong">{formatCurrency(Math.round(item.quantity * item.unitPrice), currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals + amount in words */}
      <section className="inv-bottom">
        <div className="inv-words">
          <p className="inv-label">Total in words</p>
          <p className="inv-words-value">{amountWords}</p>
        </div>
        <div className="inv-totals">
          <div className="inv-totals-row">
            <span>Subtotal</span>
            <span>{formatCurrency(totals.subtotal, currency)}</span>
          </div>
          {totals.discount > 0 && (
            <div className="inv-totals-row">
              <span>Discount{invoice.discountType === 'percent' ? ` (${invoice.discountValue}%)` : ''}</span>
              <span>−{formatCurrency(totals.discount, currency)}</span>
            </div>
          )}
          {totals.tax > 0 && (
            <div className="inv-totals-row">
              <span>{invoice.taxLabel || 'Tax'}</span>
              <span>{formatCurrency(totals.tax, currency)}</span>
            </div>
          )}
          <div className="inv-totals-row inv-totals-total">
            <span>Total</span>
            <span>{formatCurrency(totals.total, currency)}</span>
          </div>
          {paid > 0 && (
            <>
              <div className="inv-totals-row">
                <span>Paid</span>
                <span>−{formatCurrency(paid, currency)}</span>
              </div>
              <div className={cn('inv-totals-row', 'inv-totals-due', due === 0 && 'inv-totals-due-paid')}>
                <span>Balance due</span>
                <span>{formatCurrency(due, currency)}</span>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Payments + notes */}
      {(invoice.payments.length > 0 || invoice.notes) && (
        <section className="inv-extra">
          {invoice.payments.length > 0 && (
            <div>
              <p className="inv-label">Payments</p>
              <ul className="inv-payments">
                {invoice.payments.map((p) => (
                  <li key={p.id}>
                    <span className="inv-strong">{formatCurrency(p.amount, currency)}</span>
                    <span> · {PAYMENT_METHOD_LABELS[p.method]} · {formatDate(p.paidAt)}</span>
                    {p.note && <span className="inv-note-inline"> — {p.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {invoice.notes && (
            <div>
              <p className="inv-label">Notes</p>
              <p className="inv-notes">{invoice.notes}</p>
            </div>
          )}
        </section>
      )}

      <footer className="inv-footer">
        <p>Thank you for your business.</p>
        <p>Generated with Floww · {generatedAt}</p>
      </footer>
    </article>
  );
}
