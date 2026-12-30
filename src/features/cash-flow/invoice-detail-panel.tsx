import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Send, Pencil, Banknote, Trash2, Copy } from 'lucide-react';
import type { CurrencyCode, Customer, InvoiceWithRelations } from '@/types';
import { computeInvoiceTotals, totalPaid, amountDue, derivedStatusOf, PAYMENT_METHOD_LABELS, DERIVED_STATUS_LABELS } from '@/lib/calculations/invoice';
import { buildPaymentReminderText } from '@/lib/calculations/reply';
import { formatCurrency } from '@/lib/formatters/currency';
import { formatDate, formatDateTime, daysFromToday, todayISO } from '@/lib/date';
import { InvoiceStatusChip } from '@/components/ui/status-chips';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { CopyReplyButton } from '@/features/customers/reply-drafter';
import { InvoicePrintDocument } from './invoice-print-document';

/**
 * Read-only invoice sheet with payment history and balance. "Print" opens a
 * full A4 preview of the dedicated print document; printing itself stamps
 * <body> so the print stylesheet shows only the document (see global.css).
 */
export function InvoiceDetailPanel({
  invoice,
  customer,
  currency,
  businessName = '',
  onEdit,
  onRecordPayment,
  onMarkSent,
  onDelete,
  onDuplicate,
  /** Offered for every recorded payment so a mistaken entry can be undone. */
  onRemovePayment,
}: {
  invoice: InvoiceWithRelations;
  customer?: Customer;
  currency: CurrencyCode;
  /** Workspace name — signs the copyable payment reminder. */
  businessName?: string;
  onEdit?: () => void;
  onRecordPayment?: () => void;
  onMarkSent?: () => void;
  onDelete?: () => void;
  /** Offered for sent/paid invoices — copies items into a new draft for repeat billing. */
  onDuplicate?: () => void;
  onRemovePayment?: (paymentId: string) => void;
}) {
  const totals = useMemo(() => computeInvoiceTotals(invoice), [invoice]);
  const paid = useMemo(() => totalPaid(invoice.payments), [invoice.payments]);
  const due = amountDue(totals.total, paid);
  const status = derivedStatusOf(invoice, invoice.payments, todayISO());
  const today = todayISO();
  const isOverdue = status === 'overdue';
  const daysLate = isOverdue ? -daysFromToday(invoice.dueDate, today) : 0;

  const [previewOpen, setPreviewOpen] = useState(false);

  const print = () => {
    document.body.classList.add('printing-invoice');
    // afterprint fires when the dialog closes; the timeout is a fallback for
    // browsers that do not fire it (both are safe to run repeatedly).
    const cleanup = () => document.body.classList.remove('printing-invoice');
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
    window.setTimeout(cleanup, 1000);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Screen-only action toolbar — never part of the printed sheet. */}
      <div data-invoice-toolbar className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
        <span className="text-sm font-extrabold text-ink">{invoice.number}</span>
        <InvoiceStatusChip status={status} />
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {invoice.baseStatus === 'draft' && onMarkSent && (
            <Button size="sm" variant="secondary" onClick={onMarkSent}>
              <Send className="h-3.5 w-3.5" aria-hidden /> Mark as sent
            </Button>
          )}
          {invoice.baseStatus === 'sent' && due > 0 && onRecordPayment && (
            <Button size="sm" onClick={onRecordPayment}>
              <Banknote className="h-3.5 w-3.5" aria-hidden /> Record payment
            </Button>
          )}
          {invoice.baseStatus === 'sent' && due > 0 && (
            <CopyReplyButton
              text={buildPaymentReminderText({
                businessName,
                customerName: customer?.name ?? null,
                invoiceNumber: invoice.number,
                amountDueMinor: due,
                currencyCode: currency,
                dueDateISO: invoice.dueDate,
                todayISO: today,
              })}
              label="Copy reminder"
              toastMessage="Payment reminder copied."
            />
          )}
          {onEdit && (
            <Button size="sm" variant="outline" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
            </Button>
          )}
          {onDuplicate && (
            <Button size="sm" variant="outline" onClick={onDuplicate} aria-label={`Duplicate ${invoice.number} as a new draft`}>
              <Copy className="h-3.5 w-3.5" aria-hidden /> Duplicate
            </Button>
          )}
          {invoice.baseStatus === 'draft' && onDelete && (
            <Button size="sm" variant="soft-danger" onClick={onDelete} aria-label="Delete draft invoice">
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setPreviewOpen(true)}>
            <Printer className="h-3.5 w-3.5" aria-hidden /> Print
          </Button>
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin print-area bg-surface px-5 py-5" data-invoice-print>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-lg font-extrabold tracking-tight text-ink">Invoice {invoice.number}</p>
            <p className="mt-0.5 text-sm text-ink-soft">
              Issued {formatDate(invoice.issueDate)} · Due {formatDate(invoice.dueDate)}
              {isOverdue && <span className="ml-1 font-semibold text-danger-600">({daysLate} {daysLate === 1 ? 'day' : 'days'} overdue)</span>}
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xs font-bold uppercase tracking-widest text-ink-faint">Balance due</p>
            <p className={`text-xl font-extrabold ${due > 0 ? 'text-ink' : 'text-brand-600'}`}>{formatCurrency(due, currency)}</p>
            <p className="text-xs text-ink-soft">{DERIVED_STATUS_LABELS[status]}</p>
          </div>
        </div>

        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-canvas/50 p-3.5">
            <p className="text-2xs font-bold uppercase tracking-widest text-ink-faint">Billed to</p>
            <p className="mt-1 text-sm font-bold text-ink">{customer?.name ?? 'Unknown customer'}</p>
            {customer?.company && <p className="text-sm text-ink-soft">{customer.company}</p>}
            {customer?.phone && <p className="text-sm text-ink-soft">{customer.phone}</p>}
            {customer?.email && <p className="text-sm text-ink-soft">{customer.email}</p>}
          </div>
          <div className="rounded-xl border border-line bg-canvas/50 p-3.5">
            <p className="text-2xs font-bold uppercase tracking-widest text-ink-faint">Invoice summary</p>
            <dl className="mt-1 space-y-0.5 text-sm">
              <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd className="font-semibold">{formatCurrency(totals.subtotal, currency)}</dd></div>
              {totals.discount > 0 && (
                <div className="flex justify-between"><dt className="text-ink-soft">Discount</dt><dd className="font-semibold text-brand-600">−{formatCurrency(totals.discount, currency)}</dd></div>
              )}
              {totals.tax > 0 && (
                <div className="flex justify-between"><dt className="text-ink-soft">{invoice.taxLabel || 'Tax'}</dt><dd className="font-semibold">{formatCurrency(totals.tax, currency)}</dd></div>
              )}
            </dl>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-canvas/80">
              <tr>
                <th className="floww-th">Description</th>
                <th className="floww-th text-right">Qty</th>
                <th className="floww-th text-right">Unit price</th>
                <th className="floww-th text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item) => (
                <tr key={item.id} className="border-t border-line">
                  <td className="floww-td">{item.description}</td>
                  <td className="floww-td text-right tabular-nums">{item.quantity}</td>
                  <td className="floww-td text-right tabular-nums">{formatCurrency(item.unitPrice, currency)}</td>
                  <td className="floww-td text-right font-semibold tabular-nums">{formatCurrency(Math.round(item.quantity * item.unitPrice), currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-line bg-canvas/50">
              <tr>
                <td colSpan={3} className="floww-td text-right text-ink-soft">Total</td>
                <td className="floww-td text-right text-base font-extrabold">{formatCurrency(totals.total, currency)}</td>
              </tr>
              <tr>
                <td colSpan={3} className="floww-td text-right text-ink-soft">Paid</td>
                <td className="floww-td text-right font-semibold text-brand-600">{formatCurrency(paid, currency)}</td>
              </tr>
              <tr>
                <td colSpan={3} className="floww-td text-right text-ink-soft">Balance due</td>
                <td className={`floww-td text-right font-extrabold ${due > 0 ? 'text-danger-600' : 'text-brand-600'}`}>{formatCurrency(due, currency)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <section className="mt-5">
          <h3 className="mb-2 text-sm font-bold text-ink">Payment history</h3>
          {invoice.payments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-ink-soft">No payments recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {invoice.payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-surface px-4 py-2.5">
                  <span className="text-sm font-bold text-ink tabular-nums">{formatCurrency(p.amount, currency)}</span>
                  <span className="text-sm text-ink-soft">{PAYMENT_METHOD_LABELS[p.method]}</span>
                  <span className="text-xs text-ink-faint">{formatDate(p.paidAt)}</span>
                  {p.note && <span className="ml-auto max-w-[240px] truncate text-xs text-ink-faint">{p.note}</span>}
                  {onRemovePayment && (
                    <button
                      type="button"
                      onClick={() => onRemovePayment(p.id)}
                      className="rounded-md px-1.5 py-0.5 text-2xs font-semibold text-ink-faint transition-colors hover:bg-danger-50 hover:text-danger-600"
                      aria-label={`Remove the ${formatCurrency(p.amount, currency)} payment from ${formatDate(p.paidAt)}`}
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {invoice.notes && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-bold text-ink">Notes</h3>
            <p className="rounded-xl border border-line bg-canvas/50 px-4 py-3 text-sm text-ink-soft">{invoice.notes}</p>
          </section>
        )}

        <p className="mt-6 border-t border-line pt-4 text-2xs text-ink-faint">
          Floww · Generated {formatDateTime(new Date().toISOString())} · Balance is computed from recorded payments (total {formatCurrency(totals.total, currency)} − paid {formatCurrency(paid, currency)}).
        </p>
      </div>

      {/* A4 print preview — the exact document the browser will print / save as PDF. */}
      <Dialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Print preview — ${invoice.number}`}
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>
              Close
            </Button>
            <Button onClick={print}>
              <Printer className="h-4 w-4" aria-hidden /> Print / Save as PDF
            </Button>
          </>
        }
      >
        <div className="bg-canvas/80 p-4 sm:p-6">
          <InvoicePrintDocument invoice={invoice} customer={customer} currency={currency} businessName={businessName} />
        </div>
      </Dialog>

      {/* The hidden instance the print stylesheet shows: portaled straight to
          <body> so no dialog/app markup prints around it. */}
      {previewOpen &&
        createPortal(
          <div className="invoice-print-doc" aria-hidden>
            <InvoicePrintDocument invoice={invoice} customer={customer} currency={currency} businessName={businessName} />
          </div>,
          document.body,
        )}
    </div>
  );
}
