import { useMoney } from '@/hooks/useMoney';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Trash2, Plus, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import type { Customer, InvoiceInput, InvoiceWithRelations } from '@/types';
import type { InvoiceFormInput } from '@/lib/validation/schemas';
import { invoiceSchema, type InvoiceFormValues } from '@/lib/validation/schemas';
import { computeInvoiceTotals, suggestInvoiceNumber } from '@/lib/calculations/invoice';
import { toMinor } from '@/lib/calculations/money';
import { todayISO, addDaysISO } from '@/lib/date';
import { validateInvoiceStock } from '@/lib/calculations/stock';


import { useCreateInvoice, useUpdateInvoice, useProducts, useWorkspace } from '@/hooks/useData';
import { useAppData } from '@/app/providers';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/inputs';
import { MoneyInput, QuantityInput } from '@/components/forms/money-input';
import { matchesQuery } from '@/lib/utils';

/**
 * Create / edit invoice. Money is entered in major units and converted to integer
 * minor units on submit. Totals preview uses the exact production calculation.
 */

function emptyItems(): InvoiceFormValues['items'] {
  return [{ description: '', quantity: 1, unitPrice: 0, productId: '' }];
}

export function InvoiceFormDialog({
  open,
  onClose,
  initial,
  initialCustomerId,
  customers,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initial: InvoiceWithRelations | null;
  /** Preselect this customer in create mode — used by deep links from Customer Care. */
  initialCustomerId?: string | null;
  customers: Customer[];
  onSaved?: (invoiceId: string) => void;
}) {
  const { client } = useAppData();
  const { currency, symbol, fmt } = useMoney();
  const createInvoice = useCreateInvoice();
  const updateInvoice = useUpdateInvoice();
  const { data: products = [] } = useProducts();
  const { data: workspace } = useWorkspace();
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', company: '' });
  const [creating, setCreating] = useState(false);
  // Set by the "Save as draft" button just before submitting; read once then reset so
  // pressing Enter or the main button always creates a sent invoice.
  const saveAsDraftRef = useRef(false);

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<InvoiceFormInput, unknown, InvoiceFormValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      customerId: '',
      number: '',
      issueDate: todayISO(),
      dueDate: addDaysISO(todayISO(), 14),
      discountType: 'none',
      discountValue: 0,
      taxType: 'none',
      taxValue: 0,
      taxLabel: 'VAT',
      notes: '',
      items: emptyItems(),
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'items' });

  useEffect(() => {
    if (!open) return;
    setShowNewCustomer(false);
    setNewCustomer({ name: '', phone: '', company: '' });
    if (initial) {
      reset({
        customerId: initial.customerId,
        number: initial.number,
        issueDate: initial.issueDate,
        dueDate: initial.dueDate,
        discountType: initial.discountType,
        discountValue: initial.discountValue ? (initial.discountType === 'percent' ? initial.discountValue : initial.discountValue / 100) : 0,
        taxType: initial.taxType,
        taxValue: initial.taxValue ? (initial.taxType === 'percent' ? initial.taxValue : initial.taxValue / 100) : 0,
        taxLabel: initial.taxLabel || 'VAT',
        notes: initial.notes ?? '',
        items: initial.items.length > 0 ? initial.items.map((it) => ({ description: it.description, quantity: it.quantity, unitPrice: it.unitPrice / 100, productId: it.productId ?? '' })) : emptyItems(),
      });
    } else {
      void client.invoices.list().then((list) => {
        reset({
          customerId: initialCustomerId ?? '',
          number: suggestInvoiceNumber(list),
          issueDate: todayISO(),
          dueDate: addDaysISO(todayISO(), 14),
          discountType: 'none',
          discountValue: 0,
          taxType: 'none',
          taxValue: 0,
          taxLabel: 'VAT',
          notes: '',
          items: emptyItems(),
        });
      });
    }
  }, [open, initial, initialCustomerId, reset, client]);

  const watchItems = watch('items');
  const watchDiscountType = watch('discountType');
  const watchDiscountValue = watch('discountValue');
  const watchTaxType = watch('taxType');
  const watchTaxValue = watch('taxValue');

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  /** Picking a product pre-fills description + selling price; picking "Custom" clears it. */
  const pickProduct = (index: number, productId: string) => {
    const product = productById.get(productId);
    setValue(`items.${index}.productId`, productId, { shouldDirty: true });
    if (product) {
      setValue(`items.${index}.description`, `${product.name} (${product.sku})`, { shouldDirty: true });
      setValue(`items.${index}.unitPrice`, product.sellingPrice / 100, { shouldDirty: true });
    }
  };

  const stockHintFor = (index: number): string | undefined => {
    const product = productById.get(String(watchItems?.[index]?.productId ?? ''));
    if (!product) return undefined;
    return `${product.currentStock > 0 ? 'In stock' : 'Out of stock'}: ${product.currentStock} ${product.unitLabel} — stock is deducted when the invoice is sent`;
  };

  const totals = useMemo(() => {
    const items = (watchItems ?? []).map((it) => ({
      quantity: Number(it.quantity) || 0,
      unitPrice: toMinor(Number(it.unitPrice) || 0),
    }));
    return computeInvoiceTotals({
      items,
      discountType: watchDiscountType,
      discountValue:
        watchDiscountType === 'percent'
          ? Number(watchDiscountValue) || 0
          : toMinor(Number(watchDiscountValue) || 0),
      taxType: watchTaxType,
      taxValue:
        watchTaxType === 'percent'
          ? Number(watchTaxValue) || 0
          : toMinor(Number(watchTaxValue) || 0),
    });
  }, [watchItems, watchDiscountType, watchDiscountValue, watchTaxType, watchTaxValue]);

  // Duplicate-customer warning (matches phone/email of any existing customer)
  const duplicateWarning = useMemo(() => {
    if (!showNewCustomer || !newCustomer.phone) return null;
    const match = customers.find((c) => c.phone && matchesQuery(c.phone, newCustomer.phone));
    return match ? `Heads up: an existing customer “${match.name}” already uses this phone.` : null;
  }, [showNewCustomer, newCustomer.phone, customers]);

  const onSubmit = handleSubmit(async (values) => {
    const asDraft = saveAsDraftRef.current;
    saveAsDraftRef.current = false;
    if (!showNewCustomer && !values.customerId) {
      setError('customerId', { type: 'manual', message: 'Choose a customer, or use “+ New” to add one.' });
      return;
    }
    // A sent invoice with payments must never end up below what was already paid —
    // the balance would be clamped to zero and the overpayment silently hidden.
    if (initial && initial.payments.length > 0) {
      const alreadyPaid = initial.payments.reduce((acc, p) => acc + p.amount, 0);
      if (totals.total < alreadyPaid) {
        toast.error(
          `The new total (${fmt(totals.total)}) is less than the ${fmt(alreadyPaid)} already recorded on this invoice. Raise the total, or remove the incorrect payment first.`,
        );
        return;
      }
    }
    // Product-linked lines must fit the shelf before anything is written:
    // a sent edit has already deducted its old quantities (the net change must fit).
    const targetSent = initial ? initial.baseStatus : asDraft ? 'draft' : 'sent';
    if (targetSent === 'sent') {
      const problem = validateInvoiceStock(
        values.items.filter((it) => it.productId).map((it) => ({ productId: it.productId as string, quantity: Number(it.quantity) || 0 })),
        products,
        workspace?.allowNegativeStock ?? false,
        initial && initial.baseStatus === 'sent'
          ? initial.items.filter((it) => it.productId).map((it) => ({ productId: it.productId as string, quantity: it.quantity }))
          : [],
      );
      if (problem) {
        toast.error(problem);
        return;
      }
    }
    try {
      let customerId = values.customerId;
      if (showNewCustomer) {
        if (!newCustomer.name.trim()) {
          toast.error('Enter the new customer name or pick an existing customer.');
          return;
        }
        setCreating(true);
        const created = await client.customers.create({
          name: newCustomer.name.trim(),
          phone: newCustomer.phone.trim() || null,
          company: newCustomer.company.trim() || null,
        });
        customerId = created.id;
        setCreating(false);
      }

      const payload: InvoiceInput = {
        number: values.number.trim(),
        customerId,
        issueDate: values.issueDate,
        dueDate: values.dueDate,
        baseStatus: initial ? initial.baseStatus : asDraft ? 'draft' : 'sent',
        discountType: values.discountType,
        discountValue:
          values.discountType === 'percent'
            ? Number(values.discountValue) || 0
            : toMinor(Number(values.discountValue) || 0),
        taxType: values.taxType,
        taxValue:
          values.taxType === 'percent'
            ? Number(values.taxValue) || 0
            : toMinor(Number(values.taxValue) || 0),
        taxLabel: values.taxType === 'none' ? '' : values.taxLabel.trim() || 'Tax',
        notes: values.notes?.trim() || null,
        items: values.items.map((it) => ({
          description: it.description.trim(),
          quantity: Number(it.quantity),
          unitPrice: toMinor(Number(it.unitPrice) || 0),
          productId: it.productId ? it.productId : null,
        })),
      };

      if (initial) {
        await updateInvoice.mutateAsync({ id: initial.id, patch: payload });
        toast.success(`Invoice ${payload.number} updated.`);
        onSaved?.(initial.id);
      } else {
        const created = await createInvoice.mutateAsync(payload);
        toast.success(asDraft ? `Invoice ${payload.number} saved as a draft.` : `Invoice ${payload.number} created.`);
        onSaved?.(created.id);
      }
      onClose();
    } catch (err) {
      setCreating(false);
      toast.error(err instanceof Error ? err.message : 'Could not save the invoice.');
    }
  });

  const editingPaid = initial && initial.payments.length > 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? `Edit invoice ${initial.number}` : 'Create invoice'}
      description={editingPaid ? 'This invoice already has payments — payments are kept.' : undefined}
      size="xl"
      footer={
        <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-ink-soft">
            Total:{' '}
            <span className="text-base font-extrabold text-ink">{fmt(totals.total)}</span>
            <span className="ml-2 text-xs">
              ({fmt(totals.subtotal)} subtotal
              {totals.discount > 0 ? ` − ${fmt(totals.discount)} discount` : ''}
              {totals.tax > 0 ? ` + ${fmt(totals.tax)} tax` : ''})
            </span>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
            {!initial && (
              <Button
                variant="secondary"
                disabled={isSubmitting || creating}
                onClick={() => {
                  saveAsDraftRef.current = true;
                  void onSubmit();
                }}
              >
                Save as draft
              </Button>
            )}
            <Button onClick={onSubmit} loading={isSubmitting || creating}>
              {initial ? 'Save changes' : 'Create invoice'}
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={onSubmit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Customer"
            required
            htmlFor="inv-customer"
            error={errors.customerId?.message}
          >
            <div className="flex items-center gap-2">
              <Select
                id="inv-customer"
                {...register('customerId')}
                disabled={showNewCustomer}
              >
                <option value="">Choose a customer…</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.company ? ` — ${c.company}` : ''}
                  </option>
                ))}
              </Select>
              <Button size="sm" variant="outline" type="button" onClick={() => setShowNewCustomer((v) => !v)}>
                {showNewCustomer ? 'Pick existing' : '+ New'}
              </Button>
            </div>
          </Field>
          <Field label="Invoice number" required htmlFor="inv-number" error={errors.number?.message} hint="Editable — keep it unique.">
            <Input id="inv-number" {...register('number')} />
          </Field>
        </div>

        {showNewCustomer && (
          <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-4">
            <p className="mb-3 text-sm font-bold text-brand-700">New customer</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Name" required htmlFor="nc-name">
                <Input
                  id="nc-name"
                  value={newCustomer.name}
                  onChange={(e) => setNewCustomer((v) => ({ ...v, name: e.target.value }))}
                  placeholder="e.g. Hasina Akter"
                />
              </Field>
              <Field label="Phone" htmlFor="nc-phone" hint={duplicateWarning ?? undefined}>
                <Input
                  id="nc-phone"
                  value={newCustomer.phone}
                  onChange={(e) => setNewCustomer((v) => ({ ...v, phone: e.target.value }))}
                  placeholder="01XXX-XXXXXX"
                />
              </Field>
              <Field label="Business (optional)" htmlFor="nc-company">
                <Input
                  id="nc-company"
                  value={newCustomer.company}
                  onChange={(e) => setNewCustomer((v) => ({ ...v, company: e.target.value }))}
                  placeholder="Shop / company name"
                />
              </Field>
            </div>
            {duplicateWarning && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> {duplicateWarning}
              </p>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Issue date" required htmlFor="inv-issue" error={errors.issueDate?.message}>
            <Input id="inv-issue" type="date" {...register('issueDate')} />
          </Field>
          <Field label="Due date" required htmlFor="inv-due" error={errors.dueDate?.message} hint="Overdue status is derived from this date — nothing is typed manually.">
            <Input id="inv-due" type="date" {...register('dueDate')} />
          </Field>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="floww-label mb-0">Line items</p>
            <Button
              size="sm"
              variant="secondary"
              type="button"
              onClick={() => append({ description: '', quantity: 1, unitPrice: 0, productId: '' })}
            >
              <Plus className="h-4 w-4" aria-hidden /> Add item
            </Button>
          </div>
          {typeof errors.items?.message === 'string' && errors.items.message && (
            <p role="alert" className="mb-2 text-xs font-medium text-danger-600">{errors.items.message}</p>
          )}
          <div className="space-y-2">
            {fields.map((field, index) => {
              const itemErrors = errors.items?.[index];
              return (
                <div key={field.id} className="grid grid-cols-[1fr_72px_110px_36px] items-start gap-2 rounded-xl border border-line bg-canvas/50 p-2 sm:grid-cols-[1fr_90px_130px_36px]">
                  <Field label={index === 0 ? 'Product / description' : undefined} error={itemErrors?.description?.message} hint={stockHintFor(index)}>
                    <div className="space-y-1.5">
                      <Controller
                        control={control}
                        name={`items.${index}.productId`}
                        render={({ field: f }) => (
                          <Select
                            aria-label={`Product for line ${index + 1}`}
                            value={String(f.value ?? '')}
                            onChange={(e) => pickProduct(index, e.target.value)}
                          >
                            <option value="">Custom item (no stock link)…</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} — {p.currentStock} {p.unitLabel}
                              </option>
                            ))}
                          </Select>
                        )}
                      />
                      <Controller
                        control={control}
                        name={`items.${index}.description`}
                        render={({ field: f }) => (
                          <Input
                            placeholder="e.g. Block-print Cushion Cover"
                            value={String(f.value ?? '')}
                            onChange={(e) => f.onChange(e.target.value)}
                          />
                        )}
                      />
                    </div>
                  </Field>
                  <Field label={index === 0 ? 'Qty' : undefined} error={itemErrors?.quantity?.message}>
                    <Controller
                      control={control}
                      name={`items.${index}.quantity`}
                      render={({ field: f }) => {
                        // With zod v4 the coerced field's form type is unknown; the
                        // raw value is whatever the field submitted (string or number).
                        const num = Number(f.value);
                        return (
                          <QuantityInput
                            ariaLabel="Quantity"
                            value={Number.isFinite(num) ? num : ''}
                            onChange={(v) => f.onChange(v === '' ? 0 : v)}
                          />
                        );
                      }}
                    />
                  </Field>
                  <Field label={index === 0 ? `Unit price (${symbol})` : undefined} error={itemErrors?.unitPrice?.message}>
                    <Controller
                      control={control}
                      name={`items.${index}.unitPrice`}
                      render={({ field: f }) => {
                        // See the quantity field: coerced form values arrive untyped.
                        const num = Number(f.value);
                        return (
                          <MoneyInput
                            ariaLabel="Unit price"
                            currency={currency}
                            value={Number.isFinite(num) ? num : ''}
                            onChange={(v) => f.onChange(v === '' ? 0 : v)}
                          />
                        );
                      }}
                    />
                  </Field>
                  <div className="flex h-full items-end pb-1">
                    <button
                      type="button"
                      onClick={() => (fields.length > 1 ? remove(index) : undefined)}
                      disabled={fields.length <= 1}
                      aria-label={`Remove line item ${index + 1}`}
                      className="rounded-lg p-2 text-ink-faint transition-colors hover:bg-danger-50 hover:text-danger-600 disabled:opacity-30"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 rounded-xl border border-line bg-canvas/50 p-4 sm:grid-cols-3">
          <div className="space-y-3">
            <Field label="Discount" htmlFor="inv-discount-type">
              <Select id="inv-discount-type" {...register('discountType')}>
                <option value="none">No discount</option>
                <option value="percent">Percentage (%)</option>
                <option value="fixed">Fixed amount ({symbol})</option>
              </Select>
            </Field>
            {watchDiscountType !== 'none' && (
              <Controller
                control={control}
                name="discountValue"
                render={({ field: f }) => (
                  <MoneyInput
                    ariaLabel="Discount value"
                    currency={currency}
                    value={Number(f.value) || ''}
                    onChange={(v) => f.onChange(v === '' ? 0 : v)}
                  />
                )}
              />
            )}
          </div>
          <div className="space-y-3">
            <Field label="Tax" htmlFor="inv-tax-type">
              <Select id="inv-tax-type" {...register('taxType')}>
                <option value="none">No tax</option>
                <option value="percent">Percentage (%)</option>
                <option value="fixed">Fixed amount ({symbol})</option>
              </Select>
            </Field>
            {watchTaxType !== 'none' && (
              <div className="grid grid-cols-2 gap-2">
                <Controller
                  control={control}
                  name="taxValue"
                  render={({ field: f }) => (
                    <MoneyInput
                      ariaLabel="Tax value"
                      currency={currency}
                      value={Number(f.value) || ''}
                      onChange={(v) => f.onChange(v === '' ? 0 : v)}
                    />
                  )}
                />
                <Input aria-label="Tax label" placeholder="VAT" {...register('taxLabel')} />
              </div>
            )}
            {watchTaxType === 'percent' && (
              <p className="text-2xs text-ink-faint">Tax % applies after discount. A fixed tax is entered in your workspace currency.</p>
            )}
          </div>
          <Field label="Notes (optional)" htmlFor="inv-notes">
            <Textarea id="inv-notes" rows={4} placeholder="Payment instructions, delivery notes…" {...register('notes')} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}
