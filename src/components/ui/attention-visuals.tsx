import { Banknote, MessageSquareHeart, Package, Users, type LucideIcon } from 'lucide-react';
import type { AttentionKind, AttentionTimeTone } from '@/lib/calculations/attention';

/**
 * Shared visuals for attention items — one source of truth so the notification
 * bell and the Overview "Attention required" card always render identically.
 */

export const ATTENTION_ICONS: Record<AttentionKind, LucideIcon> = {
  invoice_overdue: Banknote,
  stock_out: Package,
  stock_low: Package,
  lead_followup: Users,
  complaint_urgent: MessageSquareHeart,
};

export function attentionIconTone(kind: AttentionKind): string {
  switch (kind) {
    case 'invoice_overdue':
    case 'stock_out':
      return 'bg-danger-50 text-danger-500';
    case 'stock_low':
      return 'bg-amber-50 text-amber-600';
    case 'lead_followup':
      return 'bg-info-50 text-info-500';
    case 'complaint_urgent':
      return 'bg-violet-50 text-violet-600';
  }
}

export const TIME_TONE_CLASSES: Record<AttentionTimeTone, string> = {
  danger: 'bg-danger-50 text-danger-600 border-danger-100',
  amber: 'bg-amber-50 text-amber-700 border-amber-100',
  info: 'bg-info-50 text-info-500 border-info-100',
  violet: 'bg-violet-50 text-violet-700 border-violet-100',
};
