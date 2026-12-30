import type { ChipTone } from './primitives';
import { Chip } from './primitives';
import type { ComplaintPriority, ComplaintStatus, ComplaintCategory, DerivedInvoiceStatus, LeadStage, StockStatus } from '@/types';
import type { FollowUpStatus } from '@/lib/calculations/leads';

/**
 * Domain status → chip mapping. Status is never communicated by color alone:
 * every chip carries its own text label (and alert tones add a dot).
 */

import { DERIVED_STATUS_LABELS } from '@/lib/calculations/invoice';
import { STOCK_STATUS_LABELS } from '@/lib/calculations/stock';
import { LEAD_STAGE_LABELS, FOLLOW_UP_STATUS_LABELS } from '@/lib/calculations/leads';
import { COMPLAINT_STATUS_LABELS, COMPLAINT_PRIORITY_LABELS, COMPLAINT_CATEGORY_LABELS } from '@/lib/calculations/complaints';

const INVOICE_TONES: Record<DerivedInvoiceStatus, ChipTone> = {
  draft: 'gray',
  unpaid: 'blue',
  partial: 'amber',
  paid: 'green',
  overdue: 'red',
};

export function InvoiceStatusChip({ status, className }: { status: DerivedInvoiceStatus; className?: string }) {
  return (
    <Chip tone={INVOICE_TONES[status]} dot={status === 'overdue'} className={className}>
      {DERIVED_STATUS_LABELS[status]}
    </Chip>
  );
}

const STOCK_TONES: Record<StockStatus, ChipTone> = {
  in_stock: 'green',
  low_stock: 'amber',
  out_of_stock: 'red',
};

export function StockStatusChip({ status }: { status: StockStatus }) {
  return (
    <Chip tone={STOCK_TONES[status]} dot={status !== 'in_stock'}>
      {STOCK_STATUS_LABELS[status]}
    </Chip>
  );
}

const LEAD_TONES: Record<LeadStage, ChipTone> = {
  new: 'blue',
  contacted: 'gray',
  qualified: 'violet',
  proposal: 'amber',
  won: 'green',
  lost: 'red',
};

export function LeadStageChip({ stage }: { stage: LeadStage }) {
  return <Chip tone={LEAD_TONES[stage]}>{LEAD_STAGE_LABELS[stage]}</Chip>;
}

const FOLLOWUP_TONES: Record<FollowUpStatus, ChipTone> = {
  overdue: 'red',
  due_today: 'amber',
  scheduled: 'blue',
  none: 'gray',
};

export function FollowUpChip({ status }: { status: FollowUpStatus }) {
  return (
    <Chip tone={FOLLOWUP_TONES[status]} dot={status === 'overdue'}>
      {FOLLOW_UP_STATUS_LABELS[status]}
    </Chip>
  );
}

const COMPLAINT_STATUS_TONES: Record<ComplaintStatus, ChipTone> = {
  new: 'blue',
  in_progress: 'amber',
  waiting_customer: 'violet',
  resolved: 'green',
};

export function ComplaintStatusChip({ status }: { status: ComplaintStatus }) {
  return <Chip tone={COMPLAINT_STATUS_TONES[status]}>{COMPLAINT_STATUS_LABELS[status]}</Chip>;
}

const PRIORITY_TONES: Record<ComplaintPriority, ChipTone> = {
  low: 'gray',
  normal: 'blue',
  high: 'amber',
  urgent: 'red',
};

export function PriorityChip({ priority }: { priority: ComplaintPriority }) {
  return (
    <Chip tone={PRIORITY_TONES[priority]} dot={priority === 'urgent' || priority === 'high'}>
      {COMPLAINT_PRIORITY_LABELS[priority]}
    </Chip>
  );
}

export function CategoryChip({ category }: { category: ComplaintCategory }) {
  return <Chip tone="gray">{COMPLAINT_CATEGORY_LABELS[category]}</Chip>;
}
