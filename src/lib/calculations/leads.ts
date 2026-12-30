import type { Lead, LeadInteraction, LeadStage, LeadSource, InteractionType } from '@/types';

/**
 * Sales/follow-up business logic — pure functions, unit tested.
 *
 * A lead needs attention when it is NOT won/lost AND its next follow-up date is
 * today or earlier. Won/lost leads are always excluded from follow-up alerts.
 */

export type FollowUpStatus = 'overdue' | 'due_today' | 'scheduled' | 'none';

/** Business-level stage names (standard CRM pipeline vocabulary). */
export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new: 'Prospecting',
  contacted: 'Contact Made',
  qualified: 'Qualified',
  proposal: 'Proposal Sent',
  won: 'Deal completed',
  lost: 'Deal abandoned',
};

/** One-line explanation of each stage, shown as hints/tooltips in the app. */
export const LEAD_STAGE_HINTS: Record<LeadStage, string> = {
  new: 'Lead just arrived — outreach has not started yet.',
  contacted: 'First conversation done — exploring needs and interest.',
  qualified: 'Need, budget and decision-maker confirmed — worth pursuing.',
  proposal: 'Formal quote sent — awaiting decision or negotiation.',
  won: 'The deal is done — the lead is now a paying customer.',
  lost: 'The deal fell through — kept on record for possible future follow-up.',
};

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  facebook: 'Facebook',
  website: 'Website',
  referral: 'Referral',
  walk_in: 'Walk-in',
  other: 'Other',
};

export const INTERACTION_TYPE_LABELS: Record<InteractionType, string> = {
  call: 'Call',
  message: 'Message',
  meeting: 'Meeting',
  email: 'Email',
  other: 'Other',
};

/** Pure date-based status for any follow-up date. */
export function followUpDateStatus(nextFollowUpDate: string | null, today: string): FollowUpStatus {
  if (!nextFollowUpDate) return 'none';
  if (nextFollowUpDate < today) return 'overdue';
  if (nextFollowUpDate === today) return 'due_today';
  return 'scheduled';
}

/** Does this lead need attention right now? (stage-aware, alert-ready) */
export function leadNeedsFollowUp(lead: Pick<Lead, 'stage' | 'nextFollowUpDate'>, today: string): boolean {
  if (lead.stage === 'won' || lead.stage === 'lost') return false;
  const status = followUpDateStatus(lead.nextFollowUpDate, today);
  return status === 'overdue' || status === 'due_today';
}

export function leadFollowUpStatus(lead: Pick<Lead, 'stage' | 'nextFollowUpDate'>, today: string): FollowUpStatus {
  if (lead.stage === 'won' || lead.stage === 'lost') return 'none';
  return followUpDateStatus(lead.nextFollowUpDate, today);
}

export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpStatus, string> = {
  overdue: 'Overdue',
  due_today: 'Due today',
  scheduled: 'Scheduled',
  none: 'No follow-up scheduled',
};

export function activeLeads(leads: ReadonlyArray<Pick<Lead, 'stage'>>): Array<Pick<Lead, 'stage'>> {
  return leads.filter((l) => l.stage !== 'won' && l.stage !== 'lost');
}

export function leadsNeedingFollowUp(leads: ReadonlyArray<Pick<Lead, 'stage' | 'nextFollowUpDate'>>, today: string): Array<Pick<Lead, 'stage' | 'nextFollowUpDate'>> {
  return leads.filter((l) => leadNeedsFollowUp(l, today));
}

export function wonValue(leads: ReadonlyArray<Pick<Lead, 'stage' | 'potentialValue'>>): { wonCount: number; wonValueMinor: number } {
  return leads.reduce(
    (acc, l) => {
      if (l.stage === 'won') {
        return { wonCount: acc.wonCount + 1, wonValueMinor: acc.wonValueMinor + (l.potentialValue ?? 0) };
      }
      return acc;
    },
    { wonCount: 0, wonValueMinor: 0 },
  );
}

/**
 * Share of closed deals that were won — won ÷ (won + lost), rounded to whole
 * percent. Returns null when nothing has closed yet, so the UI can say so
 * instead of showing a fake 0%.
 */
export function winRate(leads: ReadonlyArray<Pick<Lead, 'stage'>>): number | null {
  let won = 0;
  let closed = 0;
  for (const l of leads) {
    if (l.stage === 'won') {
      won += 1;
      closed += 1;
    } else if (l.stage === 'lost') {
      closed += 1;
    }
  }
  if (closed === 0) return null;
  return Math.round((won / closed) * 100);
}

/** Sort leads: most urgent follow-up first, then by creation. */
export function sortLeadsByUrgency<T extends Lead>(leads: readonly T[], today: string): T[] {
  return [...leads].sort((a, b) => {
    const aNeeds = leadNeedsFollowUp(a, today) ? 0 : 1;
    const bNeeds = leadNeedsFollowUp(b, today) ? 0 : 1;
    if (aNeeds !== bNeeds) return aNeeds - bNeeds;
    if (aNeeds === 0 && a.nextFollowUpDate !== b.nextFollowUpDate) {
      return (a.nextFollowUpDate ?? '') < (b.nextFollowUpDate ?? '') ? -1 : 1;
    }
    return a.createdAt < b.createdAt ? 1 : -1;
  });
}

export interface InteractionWithLead extends LeadInteraction {
  leadName: string;
}

export interface PipelineColumn {
  stage: LeadStage;
  label: string;
  count: number;
  /** Summed potential value in minor units. */
  valueMinor: number;
  leads: Lead[];
}

/** Kanban pipeline columns in canonical stage order, each with count and summed potential value. */
export function pipelineBoard(leads: readonly Lead[]): PipelineColumn[] {
  return (Object.keys(LEAD_STAGE_LABELS) as LeadStage[]).map((stage) => {
    const col = leads.filter((l) => l.stage === stage);
    return {
      stage,
      label: LEAD_STAGE_LABELS[stage],
      count: col.length,
      valueMinor: col.reduce((acc, l) => acc + (l.potentialValue ?? 0), 0),
      leads: [...col].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
    };
  });
}

/** Latest interaction timestamp for a lead, if any. */
export function latestInteractionAt(interactions: readonly LeadInteraction[]): string | null {
  if (interactions.length === 0) return null;
  return interactions.reduce((latest, i) => (i.createdAt > latest ? i.createdAt : latest), interactions[0].createdAt);
}
