import { useMoney } from '@/hooks/useMoney';
import { useEffect, useState } from 'react';
import type { InvoiceWithRelations } from '@/types';
import { computeInvoiceTotals, totalPaid, PAYMENT_METHOD_LABELS } from '@/lib/calculations/invoice';
import { toMinor } from '@/lib/calculations/money';


import { todayISO, isValidDateISO } from '@/lib/date';
import { useRecordPayment, withToast } from '@/hooks/useData';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/inputs';
import { MoneyInput } from '@/components/forms/money-input';

/** Record a full or partial payment. Never allows overpaying the remaining balance. */
export function PaymentDialog({
  open,
  onClose,
  invoice,
}: {
  open: boolean;
  onClose: () => void;
  invoice: InvoiceWithRelations | null;
}) {
  const recordPayment = useRecordPayment();
  const { currency, symbol, fmt } = useMoney();
  const [amount, setAmount] = useState<number | ''>('');
  const [paidAt, setPaidAt] = useState<string>(todayISO());
  const [method, setMethod] = useState<string>('cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !invoice) return;
    const totals = computeInvoiceTotals(invoice);
    const due = totals.total - totalPaid(invoice.payments);
    setAmount(due / 100);
    setPaidAt(todayISO());
    setMethod('cash');
    setNote('');
    setError(null);
  }, [open, invoice]);

  if (!invoice) return null;

  const totals = computeInvoiceTotals(invoice);
  const due = totals.total - totalPaid(invoice.payments);

  const submit = async () => {
    setError(null);
    if (amount === '' || !Number.isFinite(amount)) {
      setError('Enter a payment amount.');
      return;
    }
    if (amount <= 0) {
      setError('Payment must be greater than zero.');
      return;
    }
    if (!isValidDateISO(paidAt)) {
      setError('Enter a valid payment date.');
      return;
    }
    if (paidAt > todayISO()) {
      setError('Payment date cannot be in the future.');
      return;
    }
    const minor = toMinor(amount);
    if (minor > due) {
      setError(`Payment cannot exceed the remaining balance (${fmt(due)}).`);
      return;
    }
    setSubmitting(true);
    try {
      await withToast(
        () =>
          recordPayment.mutateAsync({
            invoiceId: invoice.id,
            payment: { amount: minor, paidAt, method: method as 'cash', note: note.trim() || null },
          }),
        minor >= due ? 'Payment recorded — invoice fully paid.' : 'Partial payment recorded.',
      );
      onClose();
    } catch {
      // toast already shown
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Record payment — ${invoice.number}`}
      description={`Remaining balance ${fmt(due)}.`}
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={submit} loading={submitting}>
            Record payment
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label={`Payment amount (${symbol})`} required error={error ?? undefined} hint={`Maximum: ${fmt(due)}`}>
          <MoneyInput currency={currency} value={amount} onChange={setAmount} ariaLabel="Payment amount" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Payment date" required>
            <Input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
          </Field>
          <Field label="Method" required>
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Note (optional)">
          <Textarea rows={2} placeholder="e.g. bKash TrxID 8F2K1A" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={() => setAmount(due / 100)}>
            Full balance
          </Button>
          {due > 100 && (
            <Button type="button" variant="outline" className="flex-1" onClick={() => setAmount(Math.floor(due / 2) / 100)}>
              Half now
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
