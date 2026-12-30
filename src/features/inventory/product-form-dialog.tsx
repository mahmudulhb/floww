import { useMoney } from '@/hooks/useMoney';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import type { Product, ProductInput } from '@/types';
import type { ProductFormInput } from '@/lib/validation/schemas';
import { productSchema, type ProductFormValues } from '@/lib/validation/schemas';
import { fromMinor, toMinor } from '@/lib/calculations/money';
import { useCreateProduct, useProducts, useUpdateProduct, useWorkspace } from '@/hooks/useData';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/inputs';
import { MoneyInput } from '@/components/forms/money-input';

const CATEGORIES = ['Textiles', 'Tableware', 'Kitchen', 'Decor', 'Metalware', 'Apparel', 'Services', 'Other'];
const UNIT_LABELS = ['pcs', 'kg', 'box', 'set', 'pair', 'dozen', 'm', 'hour'];

/** Add / edit product. SKU must be unique within the workspace. */
export function ProductFormDialog({
  open,
  onClose,
  initial,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initial: Product | null;
  onSaved?: (productId: string) => void;
}) {
  const { currency, symbol } = useMoney();
  const { data: allProducts } = useProducts();
  const workspace = useWorkspace();
  const allowNegativeStock = workspace.data?.allowNegativeStock ?? false;
  const createProduct = useCreateProduct();
  const updateProduct = useUpdateProduct();
  const [cost, setCost] = useState<number | ''>('');
  const [price, setPrice] = useState<number | ''>('');

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormInput, unknown, ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: { name: '', sku: '', category: 'Textiles', description: '', currentStock: 0, reorderLevel: 0, unitCost: 0, sellingPrice: 0, unitLabel: 'pcs' },
  });

  useEffect(() => {
    if (!open) return;
    if (initial) {
      reset({
        name: initial.name,
        sku: initial.sku,
        category: initial.category,
        description: initial.description ?? '',
        currentStock: initial.currentStock,
        reorderLevel: initial.reorderLevel,
        unitCost: fromMinor(initial.unitCost),
        sellingPrice: fromMinor(initial.sellingPrice),
        unitLabel: initial.unitLabel,
      });
      setCost(fromMinor(initial.unitCost));
      setPrice(fromMinor(initial.sellingPrice));
    } else {
      reset({ name: '', sku: '', category: 'Textiles', description: '', currentStock: 0, reorderLevel: 0, unitCost: 0, sellingPrice: 0, unitLabel: 'pcs' });
      setCost('');
      setPrice('');
    }
  }, [open, initial, reset]);

  // Categories already in use stay selectable even when they are not in the built-in list.
  const categoryOptions = Array.from(new Set([...CATEGORIES, ...(allProducts ?? []).map((p) => p.category)]));
  const stockValue = Number(watch('currentStock'));
  const negativeStockError = !allowNegativeStock && Number.isFinite(stockValue) && stockValue < 0 ? 'Stock cannot be negative. Turn on “Allow stock to go negative” in Settings first.' : undefined;

  const onSubmit = handleSubmit(async (values) => {
    if (negativeStockError) {
      toast.error(negativeStockError);
      return;
    }
    const payload: ProductInput = {
      name: values.name.trim(),
      sku: values.sku.trim().toUpperCase(),
      category: values.category.trim() || 'Other',
      description: values.description?.trim() || null,
      currentStock: Number(values.currentStock) || 0,
      reorderLevel: Number(values.reorderLevel) || 0,
      unitCost: cost === '' ? 0 : toMinor(cost),
      sellingPrice: price === '' ? 0 : toMinor(price),
      unitLabel: values.unitLabel.trim() || 'pcs',
    };
    try {
      if (initial) {
        await updateProduct.mutateAsync({ id: initial.id, patch: payload });
        toast.success(`${payload.name} updated.`);
        onSaved?.(initial.id);
      } else {
        const created = await createProduct.mutateAsync(payload);
        toast.success(`${payload.name} added.`);
        onSaved?.(created.id);
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the product.');
    }
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? `Edit product — ${initial.name}` : 'Add product'}
      
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={onSubmit} loading={isSubmitting}>{initial ? 'Save changes' : 'Add product'}</Button>
        </div>
      }
    >
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Product name" required htmlFor="p-name" error={errors.name?.message} className="sm:col-span-2">
          <Input id="p-name" placeholder="e.g. Nakshi Kantha Throw" {...register('name')} />
        </Field>
        <Field label="SKU" required htmlFor="p-sku" error={errors.sku?.message} hint="Unique within your workspace.">
          <Input id="p-sku" placeholder="e.g. NKT-001" {...register('sku')} />
        </Field>
        <Field label="Category" required htmlFor="p-category" error={errors.category?.message}>
          <Select id="p-category" {...register('category')}>
            {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field
          label="Current stock"
          required
          htmlFor="p-stock"
          error={negativeStockError ?? errors.currentStock?.message}
          hint={allowNegativeStock ? 'This workspace allows negative stock.' : undefined}
        >
          <Input id="p-stock" type="number" min={allowNegativeStock ? undefined : 0} step="any" {...register('currentStock')} />
        </Field>
        <Field label="Reorder level" required htmlFor="p-reorder" error={errors.reorderLevel?.message} hint="Floww warns when stock ≤ this level.">
          <Input id="p-reorder" type="number" min="0" step="any" {...register('reorderLevel')} />
        </Field>
        <Field label={`Unit cost (${symbol})`} required error={typeof cost === 'number' && cost < 0 ? 'Cost cannot be negative.' : undefined}>
          <MoneyInput currency={currency} value={cost} onChange={setCost} ariaLabel="Unit cost" />
        </Field>
        <Field label={`Selling price (${symbol})`} required error={typeof price === 'number' && price < 0 ? 'Price cannot be negative.' : undefined}>
          <MoneyInput currency={currency} value={price} onChange={setPrice} ariaLabel="Selling price" />
        </Field>
        <Field label="Unit label" required htmlFor="p-unit" error={errors.unitLabel?.message}>
          <Select id="p-unit" {...register('unitLabel')}>
            {UNIT_LABELS.map((u) => <option key={u} value={u}>{u}</option>)}
          </Select>
        </Field>
        <Field label="Description (optional)" htmlFor="p-desc" className="sm:col-span-2">
          <Textarea id="p-desc" rows={2} placeholder="Size, material, supplier notes…" {...register('description')} />
        </Field>
      </form>
    </Dialog>
  );
}

