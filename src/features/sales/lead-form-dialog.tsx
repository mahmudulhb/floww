import { useMoney } from '@/hooks/useMoney';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import type { Lead, LeadInput, LeadStage } from '@/types';
import type { LeadFormInput } from '@/lib/validation/schemas';
import { leadSchema, type LeadFormValues } from '@/lib/validation/schemas';
import { LEAD_STAGE_HINTS, LEAD_STAGE_LABELS, LEAD_SOURCE_LABELS } from '@/lib/calculations/leads';
import { fromMinor, toMinor } from '@/lib/calculations/money';
import { todayISO, addDaysISO } from '@/lib/date';
import { useCreateLead, useUpdateLead } from '@/hooks/useData';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/inputs';
import { MoneyInput } from '@/components/forms/money-input';

/** Add / edit lead with source, potential value, stage and next follow-up. */
export function LeadFormDialog({
  open,
  onClose,
  initial,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initial: Lead | null;
  onSaved?: (leadId: string) => void;
}) {
  const { currency, symbol } = useMoney();
  const createLead = useCreateLead();
  const updateLead = useUpdateLead();
  const [potentialValue, setPotentialValue] = useState<number | ''>('');

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<LeadFormInput, unknown, LeadFormValues>({
    resolver: zodResolver(leadSchema),
    defaultValues: {
      name: '',
      business: '',
      contactDetail: '',
      source: 'facebook',
      stage: 'new',
      notes: '',
      nextFollowUpDate: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (initial) {
      reset({
        name: initial.name,
        business: initial.business ?? '',
        contactDetail: initial.contactDetail,
        source: initial.source,
        stage: initial.stage,
        notes: initial.notes ?? '',
        nextFollowUpDate: initial.nextFollowUpDate ?? '',
      });
      setPotentialValue(initial.potentialValue === null ? '' : fromMinor(initial.potentialValue));
    } else {
      reset({ name: '', business: '', contactDetail: '', source: 'facebook', stage: 'new', notes: '', nextFollowUpDate: addDaysISO(todayISO(), 3) });
      setPotentialValue('');
    }
  }, [open, initial, reset]);

  const onSubmit = handleSubmit(async (values) => {
    const payload: LeadInput = {
      name: values.name.trim(),
      business: values.business?.trim() || null,
      contactDetail: values.contactDetail.trim(),
      source: values.source,
      potentialValue: potentialValue === '' ? null : toMinor(potentialValue),
      stage: values.stage,
      notes: values.notes?.trim() || null,
      nextFollowUpDate: values.nextFollowUpDate?.trim() || null,
    };
    try {
      if (initial) {
        await updateLead.mutateAsync({ id: initial.id, patch: payload });
        toast.success(`Lead ${payload.name} updated.`);
        onSaved?.(initial.id);
      } else {
        const created = await createLead.mutateAsync(payload);
        toast.success(`Lead ${payload.name} added.`);
        onSaved?.(created.id);
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the lead.');
    }
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? `Edit lead — ${initial.name}` : 'Add lead'}
      description="Never let an interested buyer disappear — schedule the next follow-up now."
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={onSubmit} loading={isSubmitting}>{initial ? 'Save changes' : 'Add lead'}</Button>
        </div>
      }
    >
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" required htmlFor="l-name" error={errors.name?.message}>
          <Input id="l-name" placeholder="e.g. Shakil Hossain" {...register('name')} />
        </Field>
        <Field label="Business (optional)" htmlFor="l-business">
          <Input id="l-business" placeholder="e.g. Shakil Events" {...register('business')} />
        </Field>
        <Field label="Phone / email / contact" required htmlFor="l-contact" error={errors.contactDetail?.message}>
          <Input id="l-contact" placeholder="Phone or Messenger link" {...register('contactDetail')} />
        </Field>
        <Field label="Source" required htmlFor="l-source">
          <Select id="l-source" {...register('source')}>
            {Object.entries(LEAD_SOURCE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </Field>
        <Field label={`Potential value (${symbol}, optional)`} hint="Expected deal size if the lead converts.">
          <MoneyInput currency={currency} value={potentialValue} onChange={setPotentialValue} ariaLabel="Potential value" />
        </Field>
        <Field label="Stage" required htmlFor="l-stage" hint={LEAD_STAGE_HINTS[watch('stage')]}>
          <Select id="l-stage" {...register('stage')}>
            {(Object.keys(LEAD_STAGE_LABELS) as LeadStage[]).map((value) => (
              <option key={value} value={value} title={LEAD_STAGE_HINTS[value]}>{LEAD_STAGE_LABELS[value]}</option>
            ))}
          </Select>
        </Field>
        <Field label="Next follow-up date" htmlFor="l-followup" hint="Leave empty for “No follow-up scheduled”.">
          <Input id="l-followup" type="date" {...register('nextFollowUpDate')} />
        </Field>
        <Field label="Notes (optional)" htmlFor="l-notes" className="sm:col-span-2">
          <Textarea id="l-notes" rows={3} placeholder="What are they interested in? Price range? Timing?" {...register('notes')} />
        </Field>
      </form>
    </Dialog>
  );
}

