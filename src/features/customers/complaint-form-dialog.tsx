import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Wand2, Pencil } from 'lucide-react';
import type { Complaint, ComplaintCategory, ComplaintPriority, Customer } from '@/types';
import type { ComplaintFormInput } from '@/lib/validation/schemas';
import { complaintSchema, type ComplaintFormValues } from '@/lib/validation/schemas';
import { classifyMessage, COMPLAINT_CATEGORY_LABELS, COMPLAINT_PRIORITY_LABELS } from '@/lib/calculations/complaints';
import { useCreateComplaint, useUpdateComplaint, withToast } from '@/hooks/useData';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/inputs';
import { Chip } from '@/components/ui/primitives';

/**
 * Add feedback/message with the transparent classifier previewing live as you type
 * (or paste) the customer's words. Category/priority are suggestions — always editable.
 */
export function ComplaintFormDialog({
  open,
  onClose,
  customers,
  initial,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  customers: Customer[];
  initial: Complaint | null;
  onSaved?: (complaintId: string) => void;
}) {
  const createComplaint = useCreateComplaint();
  const updateComplaint = useUpdateComplaint();
  const [message, setMessage] = useState('');
  const [linkedCustomerId, setLinkedCustomerId] = useState<string>('');
  const [assignedTo, setAssignedTo] = useState('');
  const [manualCategory, setManualCategory] = useState<ComplaintCategory | null>(null);
  const [manualPriority, setManualPriority] = useState<ComplaintPriority | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<ComplaintFormInput, unknown, ComplaintFormValues>({
    resolver: zodResolver(complaintSchema),
    defaultValues: { customerName: '', customerId: '', message: '', assignedTo: '' },
  });

  useEffect(() => {
    if (!open) return;
    if (initial) {
      reset({ customerName: initial.customerName, customerId: initial.customerId ?? '', message: initial.message, assignedTo: initial.assignedTo ?? '' });
      setMessage(initial.message);
      setLinkedCustomerId(initial.customerId ?? '');
      setAssignedTo(initial.assignedTo ?? '');
      setManualCategory(initial.category);
      setManualPriority(initial.priority);
    } else {
      reset({ customerName: '', customerId: '', message: '', assignedTo: '' });
      setMessage('');
      setLinkedCustomerId('');
      setAssignedTo('');
      setManualCategory(null);
      setManualPriority(null);
    }
  }, [open, initial, reset]);

  // Linking a customer fills the (disabled) name input with the name that will be
  // recorded, so the dialog never shows an empty field for an identified person.
  // The ref skips the initial edit-state population — only user-driven link
  // changes rewrite the field; unlinking keeps the text for manual editing.
  const prevLinkedId = useRef(linkedCustomerId);
  useEffect(() => {
    if (linkedCustomerId === prevLinkedId.current) return;
    prevLinkedId.current = linkedCustomerId;
    if (!linkedCustomerId) return;
    const linked = customers.find((c) => c.id === linkedCustomerId);
    if (linked) setValue('customerName', linked.name);
  }, [linkedCustomerId, customers, setValue]);

  const suggestion = message.trim().length >= 3 ? classifyMessage(message) : null;
  const category = manualCategory ?? suggestion?.category ?? 'other';
  const priority = manualPriority ?? suggestion?.priority ?? 'normal';
  const selectedCustomer = customers.find((c) => c.id === linkedCustomerId);

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true);
    try {
      if (initial) {
        await withToast(
          () =>
            updateComplaint.mutateAsync({
              id: initial.id,
              // The edit form shows message and customer as editable, so they are saved too.
              patch: {
                category,
                priority,
                assignedTo: assignedTo.trim() || null,
                customerId: linkedCustomerId || null,
                customerName: selectedCustomer?.name ?? values.customerName.trim(),
                message: message.trim(),
              },
            }),
          'Feedback updated.',
        );
      } else {
        const created = await withToast(
          () =>
            createComplaint.mutateAsync({
              customerId: linkedCustomerId || null,
              customerName: selectedCustomer?.name ?? values.customerName.trim(),
              message: message.trim(),
              category,
              priority,
              flagged: suggestion?.flagged ?? false,
              matchedRules: suggestion?.matchedRules ?? [],
            }),
          'Feedback recorded.',
        );
        onSaved?.(created.id);
      }
      onClose();
    } catch {
      // toast shown
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? `Edit feedback — ${initial.customerName}` : 'Add customer feedback / message'}
      description="Paste the customer's message (Messenger, SMS, WhatsApp)."
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button onClick={onSubmit} loading={submitting}>{initial ? 'Save changes' : 'Record feedback'}</Button>
        </div>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Link to existing customer (optional)" htmlFor="cm-customer">
            <Select
              id="cm-customer"
              value={linkedCustomerId}
              onChange={(e) => setLinkedCustomerId(e.target.value)}
            >
              <option value="">Not linked / new person</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.company ? ` — ${c.company}` : ''}</option>
              ))}
            </Select>
          </Field>
          <Field label="Customer name" required error={errors.customerName?.message} hint={linkedCustomerId ? undefined : 'Shown in the inbox.'}>
            <Input
              placeholder="e.g. Nadia Islam"
              disabled={Boolean(linkedCustomerId)}
              {...register('customerName')}
            />
          </Field>
        </div>

        <Field label="Customer message" required error={errors.message?.message} hint="Copy the message exactly as the customer wrote it.">
          <Textarea
            rows={4}
            placeholder="e.g. “I paid three days ago but my order still has not arrived.”"
            {...register('message', { onChange: (e) => setMessage(e.target.value) })}
          />
        </Field>

        {suggestion && (
          <div className="rounded-xl border border-line bg-canvas/60 p-3.5">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-faint">Suggested (editable)</p>
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone={suggestion.flagged ? 'amber' : 'green'} dot={suggestion.flagged}>
                {suggestion.flagged ? 'Likely complaint' : 'Does not look like a complaint'}
              </Chip>
              <Chip tone="gray">{COMPLAINT_CATEGORY_LABELS[suggestion.category]}</Chip>
              <Chip tone="gray">{COMPLAINT_PRIORITY_LABELS[suggestion.priority]} priority</Chip>
              {manualCategory && <Chip tone="violet">category set manually</Chip>}
              {manualPriority && <Chip tone="violet">priority set manually</Chip>}
            </div>
            {suggestion.matchedRules.length > 0 && (
              <ul className="mt-2 space-y-1">
                {suggestion.matchedRules.slice(0, 5).map((rule) => (
                  <li key={rule} className="text-xs text-ink-soft">• {rule}</li>
                ))}
                {suggestion.matchedRules.length > 5 && (
                  <li className="text-xs text-ink-faint">+ {suggestion.matchedRules.length - 5} more matches…</li>
                )}
              </ul>
            )}
            <p className="mt-2 text-2xs text-ink-faint">This keyword classifier is a helpful first pass, not a perfect judge — correct anything that looks wrong below.</p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Category" hint={suggestion ? 'Pre-filled from the message' : undefined}>
            <Select value={category} onChange={(e) => setManualCategory(e.target.value as ComplaintCategory)}>
              {(Object.keys(COMPLAINT_CATEGORY_LABELS) as ComplaintCategory[]).map((c) => (
                <option key={c} value={c}>{COMPLAINT_CATEGORY_LABELS[c]}</option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={priority} onChange={(e) => setManualPriority(e.target.value as ComplaintPriority)}>
              {(Object.keys(COMPLAINT_PRIORITY_LABELS) as ComplaintPriority[]).map((p) => (
                <option key={p} value={p}>{COMPLAINT_PRIORITY_LABELS[p]}</option>
              ))}
            </Select>
          </Field>
          <Field label="Assigned to (optional)">
            <Input placeholder="e.g. Nusrat (floor)" {...register('assignedTo', { onChange: (e) => setAssignedTo(e.target.value) })} />
          </Field>
        </div>

        <p className="flex items-center gap-1.5 text-2xs text-ink-faint">
          <Wand2 className="h-3.5 w-3.5" aria-hidden />
          After saving, open the complaint to draft a reply. No message is ever sent automatically from Floww.
          <Pencil className="h-3 w-3" aria-hidden />
        </p>
      </form>
    </Dialog>
  );
}
