import { usePageTitle } from '@/hooks/usePageTitle';
import { useMoney } from '@/hooks/useMoney';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus, Search, X, Users, Pencil, Trash2, Phone, Mail, MessageSquare, CalendarClock, StickyNote, ArrowRight, Award, XCircle, Download, List, LayoutGrid, AlertTriangle } from 'lucide-react';
import type { InteractionType, Lead, LeadStage } from '@/types';
import {
  activeLeads,
  INTERACTION_TYPE_LABELS,
  leadFollowUpStatus,
  leadNeedsFollowUp,
  LEAD_SOURCE_LABELS,
  LEAD_STAGE_HINTS,
  LEAD_STAGE_LABELS,
  leadsNeedingFollowUp,
  pipelineBoard,
  sortLeadsByUrgency,
  winRate,
  wonValue,
} from '@/lib/calculations/leads';


import { fromMinor } from '@/lib/calculations/money';
import { downloadCSV } from '@/lib/download';
import { formatDate, formatDateTime, localDateOfTimestamp, todayISO, addDaysISO, daysFromToday } from '@/lib/date';
import { useDeleteLead, useInteractions, useLeads, useLogInteraction, useUpdateLead, withToast } from '@/hooks/useData';
import { Card, CardBody, CardHeader, PageHeader, StatCard, EmptyState, Skeleton, TableWrap, Chip, QueryErrorState } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/inputs';
import { FollowUpChip, LeadStageChip } from '@/components/ui/status-chips';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { LeadFormDialog } from './lead-form-dialog';
import { cn, matchesQuery } from '@/lib/utils';

type StageFilter = 'all' | 'active' | 'needs_followup' | 'won' | 'lost' | LeadStage;
type FollowUpFilter = 'all' | 'overdue' | 'due_today' | 'unscheduled';

/** Sales module: leads, follow-ups and interaction history. */
export function SalesPage() {
  usePageTitle('Sales');
  const leads = useLeads();
  const { fmt } = useMoney();
  const updateLead = useUpdateLead();
  const deleteLead = useDeleteLead();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = todayISO();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Lead | null>(null);
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('lead'));
  const [deleting, setDeleting] = useState<Lead | null>(null);
  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [followUpFilter, setFollowUpFilter] = useState<FollowUpFilter>('all');
  const [view, setView] = useState<'list' | 'board'>('list');

  // Drag & drop state for the pipeline board.
  const [dragLeadId, setDragLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStage | null>(null);

  useEffect(() => {
    const leadId = searchParams.get('lead');
    if (leadId) {
      setDetailId(leadId);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const all = useMemo(() => leads.data ?? [], [leads.data]);
  const summary = useMemo(() => {
    const active = activeLeads(all);
    const needing = leadsNeedingFollowUp(all, today);
    const dueToday = needing.filter((l) => l.nextFollowUpDate === today).length;
    const won = wonValue(all);
    return {
      active: active.length,
      dueToday,
      overdue: needing.length - dueToday,
      wonCount: won.wonCount,
      wonValue: won.wonValueMinor,
      winRate: winRate(all),
    };
  }, [all, today]);

  const filtered = useMemo(() => {
    const q = query.trim();
    return all.filter((l) => {
      if (q && !(matchesQuery(l.name, q) || matchesQuery(l.business, q) || matchesQuery(l.contactDetail, q))) return false;
      if (stageFilter === 'active' && (l.stage === 'won' || l.stage === 'lost')) return false;
      if ((stageFilter === 'won' || stageFilter === 'lost') && l.stage !== stageFilter) return false;
      if (stageFilter !== 'all' && stageFilter !== 'active' && stageFilter !== 'won' && stageFilter !== 'lost' && l.stage !== stageFilter) return false;
      const fu = leadFollowUpStatus(l, today);
      if (followUpFilter === 'overdue' && fu !== 'overdue') return false;
      if (followUpFilter === 'due_today' && fu !== 'due_today') return false;
      if (followUpFilter === 'unscheduled' && (l.stage !== 'won' && l.stage !== 'lost') && l.nextFollowUpDate !== null) return false;
      return true;
    });
  }, [all, query, stageFilter, followUpFilter, today]);

  const detailLead = all.find((l) => l.id === detailId) ?? null;
  const activeFilters = query !== '' || stageFilter !== 'all' || followUpFilter !== 'all';

  // The three leads worth calling first: overdue follow-ups before today's.
  const followUpFocus = useMemo(() => {
    const needing = all.filter((l) => leadNeedsFollowUp(l, today));
    return sortLeadsByUrgency(needing, today).slice(0, 3);
  }, [all, today]);

  // Export what you see: the current filtered lead list as CSV.
  const exportCSV = () => {
    const rows = filtered.map((l) => ({
      name: l.name,
      business: l.business ?? '',
      contact: l.contactDetail,
      source: LEAD_SOURCE_LABELS[l.source],
      potential_value: l.potentialValue !== null ? fromMinor(l.potentialValue) : '',
      stage: LEAD_STAGE_LABELS[l.stage],
      next_follow_up: l.nextFollowUpDate ?? '',
      last_contacted: l.lastContactedAt ? localDateOfTimestamp(l.lastContactedAt) : '',
      notes: l.notes ?? '',
    }));
    downloadCSV(`floww-leads-${todayISO()}.csv`, rows);
    toast.success(`${rows.length} leads exported to CSV.`);
  };

  const setStage = async (lead: Lead, stage: LeadStage) => {
    try {
      await withToast(() => updateLead.mutateAsync({ id: lead.id, patch: { stage } }), `${lead.name} moved to ${LEAD_STAGE_LABELS[stage]}.`);
    } catch {
      // toast shown
    }
  };

  // Drop a dragged board card on a stage column — no-op when the stage is unchanged.
  const dropToStage = (stage: LeadStage) => {
    const id = dragLeadId;
    setDragOverStage(null);
    setDragLeadId(null);
    if (!id) return;
    const lead = filtered.find((x) => x.id === id);
    if (lead && lead.stage !== stage) void setStage(lead, stage);
  };

  return (
    <>
      <PageHeader
        title="Sales"
        actions={
          <span className="inline-flex items-center gap-2">
            <Button variant="outline" disabled={filtered.length === 0} onClick={exportCSV}>
              <Download className="h-4 w-4" aria-hidden /> Export CSV
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden /> Add lead
            </Button>
          </span>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Active leads"
          value={String(summary.active)}
          hint="Not Deal completed or Deal abandoned"
          tone="blue"
          icon={<Users className="h-5 w-5" aria-hidden />}
          loading={leads.isLoading}
          onClick={() => setStageFilter('active')}
        />
        <StatCard
          label="Due today"
          value={String(summary.dueToday)}
          hint="Follow-ups scheduled for today"
          tone={summary.dueToday > 0 ? 'amber' : 'neutral'}
          icon={<CalendarClock className="h-5 w-5" aria-hidden />}
          loading={leads.isLoading}
          onClick={() => setFollowUpFilter('due_today')}
        />
        <StatCard
          label="Overdue follow-ups"
          value={String(summary.overdue)}
          hint="Were scheduled before today"
          tone={summary.overdue > 0 ? 'red' : 'green'}
          icon={<AlertTriangle className="h-5 w-5" aria-hidden />}
          loading={leads.isLoading}
          onClick={() => setFollowUpFilter('overdue')}
        />
        <StatCard
          label="Deal completed"
          value={`${summary.wonCount}`}
          hint={
            <span className="flex flex-col gap-0.5">
              <span>{fmt(summary.wonValue)} recorded value</span>
              <span className="font-semibold">
                {summary.winRate === null ? 'No closed deals yet' : `${summary.winRate}% win rate of closed deals`}
              </span>
            </span>
          }
          tone="green"
          icon={<Award className="h-5 w-5" aria-hidden />}
          loading={leads.isLoading}
          onClick={() => setStageFilter('won')}
        />
      </div>

      {followUpFocus.length > 0 && (
        <Card className="mt-6 border-amber-100">
          <CardHeader
            title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden /> Follow-up focus</span>}
            subtitle={`Your ${followUpFocus.length} most urgent lead${followUpFocus.length === 1 ? '' : 's'} — overdue first, then due today`}
            actions={<Button size="sm" variant="outline" onClick={() => setFollowUpFilter('overdue')}>Show overdue only</Button>}
          />
          <CardBody className="space-y-2">
            {followUpFocus.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-canvas/50 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    className="truncate text-sm font-bold text-ink hover:text-brand-600 hover:underline underline-offset-2"
                    onClick={() => setDetailId(l.id)}
                  >
                    {l.name}
                    {l.business ? <span className="font-normal text-ink-soft"> — {l.business}</span> : null}
                  </button>
                  <p className="text-xs text-ink-soft">
                    {l.nextFollowUpDate ? `Was scheduled for ${formatDate(l.nextFollowUpDate)}` : 'No follow-up scheduled yet'}
                    {l.contactDetail ? ` · ${l.contactDetail}` : ''}
                  </p>
                </div>
                <FollowUpChip status={leadFollowUpStatus(l, today)} />
                <Button size="sm" variant="secondary" onClick={() => setDetailId(l.id)}>
                  Open <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <Card className="mt-6">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden />
            <Input aria-label="Search leads" placeholder="Search lead or business…" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Select aria-label="Filter by stage" className="w-auto min-w-[150px]" value={stageFilter} onChange={(e) => setStageFilter(e.target.value as StageFilter)}>
            <option value="all">All stages</option>
            <option value="active">Active only</option>
            {(Object.keys(LEAD_STAGE_LABELS) as LeadStage[]).map((s) => (
              <option key={s} value={s} title={LEAD_STAGE_HINTS[s]}>{LEAD_STAGE_LABELS[s]}</option>
            ))}
          </Select>
          <Select aria-label="Filter by follow-up" className="w-auto min-w-[170px]" value={followUpFilter} onChange={(e) => setFollowUpFilter(e.target.value as FollowUpFilter)}>
            <option value="all">All follow-ups</option>
            <option value="overdue">Overdue</option>
            <option value="due_today">Due today</option>
            <option value="unscheduled">No follow-up scheduled</option>
          </Select>
          {activeFilters && (
            <Button variant="ghost" size="sm" onClick={() => { setQuery(''); setStageFilter('all'); setFollowUpFilter('all'); }}>
              <X className="h-3.5 w-3.5" aria-hidden /> Clear
            </Button>
          )}
          <span className="ml-auto flex items-center gap-3">
            <span className="flex overflow-hidden rounded-lg border border-line" role="group" aria-label="View mode">
              <button
                type="button"
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold', view === 'list' ? 'bg-brand-50 text-brand-700' : 'text-ink-soft hover:bg-canvas')}
              >
                <List className="h-3.5 w-3.5" aria-hidden /> List
              </button>
              <button
                type="button"
                aria-pressed={view === 'board'}
                onClick={() => setView('board')}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold', view === 'board' ? 'bg-brand-50 text-brand-700' : 'text-ink-soft hover:bg-canvas')}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden /> Board
              </button>
            </span>
            <span className="text-xs text-ink-faint">{filtered.length} of {all.length}</span>
          </span>
        </div>

          {leads.isError ? (
            <CardBody>
              <QueryErrorState onRetry={() => void leads.refetch()} />
            </CardBody>
          ) : leads.isLoading ? (
          <CardBody className="space-y-3">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
          </CardBody>
        ) : filtered.length === 0 ? (
          <CardBody>
            <EmptyState
              icon={<Users className="h-6 w-6" aria-hidden />}
              title={activeFilters ? 'No leads match these filters' : 'No leads yet'}
              description={activeFilters ? 'Try clearing the search or filters.' : undefined}
              action={!activeFilters ? (
                <Button onClick={() => { setEditing(null); setFormOpen(true); }}>
                  <Plus className="h-4 w-4" aria-hidden /> Add lead
                </Button>
              ) : undefined}
            />
          </CardBody>
        ) : view === 'board' ? (
          <CardBody>
            <p className="mb-3 text-2xs text-ink-faint">
              Tip: drag a card into another column to move the lead through the pipeline — drop on Deal completed / Deal abandoned to close it. You can also change stages from the list view.
            </p>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {pipelineBoard(filtered).map((col) => (
                <div
                  key={col.stage}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverStage(col.stage);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverStage((s) => (s === col.stage ? null : s));
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    dropToStage(col.stage);
                  }}
                  className={cn(
                    'min-w-[240px] flex-1 rounded-xl border p-2.5 transition-shadow',
                    col.stage === 'won' && 'border-brand-100 bg-brand-50/40',
                    col.stage === 'lost' && 'border-danger-100 bg-danger-50/40',
                    col.stage !== 'won' && col.stage !== 'lost' && 'border-line bg-canvas/40',
                    dragOverStage === col.stage && dragLeadId !== null && 'border-brand-300 bg-brand-50/50 ring-2 ring-brand-300',
                  )}
                >
                  <div className="flex items-center justify-between gap-2 px-1 pb-1.5" title={LEAD_STAGE_HINTS[col.stage]}>
                    <p className="truncate text-xs font-bold uppercase tracking-wide text-ink-soft">{col.label}</p>
                    <Chip tone={col.stage === 'won' ? 'green' : col.stage === 'lost' ? 'red' : 'gray'}>{col.count}</Chip>
                  </div>
                  <p className="px-1 pb-2 text-2xs font-semibold text-ink-faint">{fmt(col.valueMinor)} potential</p>
                  <div className="space-y-2">
                    {col.leads.map((l) => {
                      const next: LeadStage | null = l.stage === 'new' ? 'contacted' : l.stage === 'contacted' ? 'qualified' : l.stage === 'qualified' ? 'proposal' : null;
                      return (
                        <div
                          key={l.id}
                          draggable
                          onDragStart={(e) => {
                            setDragLeadId(l.id);
                            e.dataTransfer.setData('text/plain', l.id);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => {
                            setDragLeadId(null);
                            setDragOverStage(null);
                          }}
                          className={cn(
                            'rounded-lg border border-line bg-surface p-2.5 transition-opacity',
                            dragLeadId === l.id && 'opacity-40',
                          )}
                        >
                          <button type="button" className="block w-full min-w-0 text-left" onClick={() => setDetailId(l.id)}>
                            <span className="block truncate text-sm font-bold text-ink hover:text-brand-600">{l.name}</span>
                            {l.business && <span className="block truncate text-xs text-ink-soft">{l.business}</span>}
                            {/* flex-wrap: a long chip ("No follow-up scheduled") plus the
                                money value exceed a 240px board card — wrap instead of
                                overflowing the card border. */}
                            <span className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                              <span className="text-xs font-bold tabular-nums text-ink-soft">{l.potentialValue !== null ? fmt(l.potentialValue) : '—'}</span>
                              <FollowUpChip status={leadFollowUpStatus(l, today)} />
                            </span>
                          </button>
                          {(next || l.stage === 'proposal') && (
                            <div className="mt-2 flex items-center gap-1">
                              {next && (
                                <Button size="sm" variant="ghost" className="!px-2 text-xs font-bold text-brand-600" aria-label={`Move ${l.name} to ${LEAD_STAGE_LABELS[next]}`} onClick={() => void setStage(l, next)}>
                                  <ArrowRight className="h-3.5 w-3.5" aria-hidden /> {LEAD_STAGE_LABELS[next]}
                                </Button>
                              )}
                              {l.stage === 'proposal' && (
                                <>
                                  <Button size="sm" variant="ghost" aria-label={`Mark ${l.name} as Deal completed`} onClick={() => void setStage(l, 'won')}>
                                    <Award className="h-4 w-4 text-brand-600" aria-hidden />
                                  </Button>
                                  <Button size="sm" variant="ghost" aria-label={`Mark ${l.name} as Deal abandoned`} onClick={() => void setStage(l, 'lost')}>
                                    <XCircle className="h-4 w-4 text-danger-500" aria-hidden />
                                  </Button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {col.leads.length === 0 && <p className="px-1 py-1.5 text-2xs text-ink-faint">No leads here</p>}
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <th className="floww-th">Lead</th>
                <th className="floww-th">Contact</th>
                <th className="floww-th">Source</th>
                <th className="floww-th text-right">Potential value</th>
                <th className="floww-th">Stage</th>
                <th className="floww-th">Next follow-up</th>
                <th className="floww-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l) => {
                const fu = leadFollowUpStatus(l, today);
                return (
                  <tr key={l.id} className="floww-table-row">
                    <td className="floww-td">
                      <button type="button" className="font-bold text-ink hover:text-brand-600 hover:underline underline-offset-2" onClick={() => setDetailId(l.id)}>
                        {l.name}
                      </button>
                      {l.business && <span className="block text-xs text-ink-soft">{l.business}</span>}
                    </td>
                    <td className="floww-td text-xs text-ink-soft">{l.contactDetail}</td>
                    <td className="floww-td">{LEAD_SOURCE_LABELS[l.source]}</td>
                    <td className="floww-td text-right font-semibold tabular-nums">{l.potentialValue !== null ? fmt(l.potentialValue) : '—'}</td>
                    <td className="floww-td">
                      <Select
                        aria-label={`Stage for ${l.name}`}
                        className="!w-[130px] !py-1.5 text-xs"
                        value={l.stage}
                        onChange={(e) => void setStage(l, e.target.value as LeadStage)}
                      >
                        {(Object.keys(LEAD_STAGE_LABELS) as LeadStage[]).map((s) => (
                          <option key={s} value={s} title={LEAD_STAGE_HINTS[s]}>{LEAD_STAGE_LABELS[s]}</option>
                        ))}
                      </Select>
                    </td>
                    <td className="floww-td">
                      {l.nextFollowUpDate ? (
                        <span className="flex flex-col gap-0.5">
                          <span className="text-sm">{formatDate(l.nextFollowUpDate)}</span>
                          <FollowUpChip status={fu} />
                        </span>
                      ) : (
                        <span className="flex flex-col gap-1">
                          <span className="text-xs text-ink-faint">No follow-up scheduled</span>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="!px-2 text-xs font-bold text-brand-600"
                            onClick={() =>
                              void withToast(
                                () => updateLead.mutateAsync({ id: l.id, patch: { nextFollowUpDate: addDaysISO(today, 3) } }),
                                `Follow-up for ${l.name} scheduled.`,
                              ).catch(() => undefined)
                            }
                          >
                            <CalendarClock className="h-3.5 w-3.5" aria-hidden /> Schedule +3 days
                          </Button>
                        </span>
                      )}
                    </td>
                    <td className="floww-td text-right">
                      <span className="inline-flex items-center gap-1">
                        {l.stage !== 'won' && l.stage !== 'lost' && (
                          <>
                            <Button size="sm" variant="ghost" aria-label={`Mark ${l.name} as Deal completed`} onClick={() => void setStage(l, 'won')}>
                              <Award className="h-4 w-4 text-brand-600" aria-hidden />
                            </Button>
                            <Button size="sm" variant="ghost" aria-label={`Mark ${l.name} as Deal abandoned`} onClick={() => void setStage(l, 'lost')}>
                              <XCircle className="h-4 w-4 text-danger-500" aria-hidden />
                            </Button>
                          </>
                        )}
                        <Button size="sm" variant="ghost" aria-label={`Edit ${l.name}`} onClick={() => { setEditing(l); setFormOpen(true); }}>
                          <Pencil className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button size="sm" variant="ghost" aria-label={`Remove ${l.name}`} onClick={() => setDeleting(l)}>
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <LeadFormDialog open={formOpen} onClose={() => setFormOpen(false)} initial={editing} onSaved={(id) => setDetailId(id)} />

      <LeadDetailDialog
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        lead={detailLead}
        onEdit={() => {
          setEditing(detailLead);
          setDetailId(null);
          setFormOpen(true);
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Remove lead?"
        message={`“${deleting?.name ?? ''}” and their interaction history will be permanently removed.`}
        confirmLabel="Remove lead"
        onConfirm={async () => {
          if (deleting) await deleteLead.mutateAsync(deleting.id);
        }}
      />
    </>
  );
}

/* ------------------------------ Lead detail -------------------------------- */

function LeadDetailDialog({
  open,
  onClose,
  lead,
  onEdit,
}: {
  open: boolean;
  onClose: () => void;
  lead: Lead | null;
  onEdit: () => void;
}) {
  const interactions = useInteractions(lead?.id ?? null);
  const { fmt } = useMoney();
  const logInteraction = useLogInteraction();
  const updateLead = useUpdateLead();
  const today = todayISO();

  const [logOpen, setLogOpen] = useState(false);
  const [type, setType] = useState<InteractionType>('call');
  const [note, setNote] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLogOpen(false);
    setNote('');
    setNextDate('');
    setType('call');
  }, [open, lead?.id]);

  if (!lead) return null;

  const fu = leadFollowUpStatus(lead, today);
  const daysDiff = lead.nextFollowUpDate ? daysFromToday(lead.nextFollowUpDate, today) : null;

  const submitLog = async () => {
    if (!note.trim()) {
      toast.error('Add a short note about what happened.');
      return;
    }
    setSubmitting(true);
    try {
      await withToast(
        () =>
          logInteraction.mutateAsync({
            leadId: lead.id,
            type,
            note: note.trim(),
            nextFollowUpDate: nextDate || null,
          }),
        'Interaction logged.',
      );
      setLogOpen(false);
      setNote('');
      setNextDate('');
    } catch {
      // toast shown
    } finally {
      setSubmitting(false);
    }
  };

  const iconFor = (t: InteractionType) => {
    switch (t) {
      case 'call': return <Phone className="h-4 w-4" aria-hidden />;
      case 'message': return <MessageSquare className="h-4 w-4" aria-hidden />;
      case 'meeting': return <Users className="h-4 w-4" aria-hidden />;
      case 'email': return <Mail className="h-4 w-4" aria-hidden />;
      default: return <StickyNote className="h-4 w-4" aria-hidden />;
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={lead.name}
      description={`${lead.business ? `${lead.business} · ` : ''}${LEAD_SOURCE_LABELS[lead.source]} · potential ${lead.potentialValue !== null ? fmt(lead.potentialValue) : '—'}`}
      size="md"
      footer={
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="secondary" onClick={() => setLogOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden /> Log interaction
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onEdit}>
              <Pencil className="h-4 w-4" aria-hidden /> Edit
            </Button>
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-canvas/50 p-3.5">
            <p className="text-2xs font-bold uppercase tracking-widest text-ink-faint">Stage</p>
            {/* flex-wrap: the chip + both close-out buttons are wider than half a
                dialog — without wrapping they overflow into the next card. */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <LeadStageChip stage={lead.stage} />
              {lead.stage !== 'won' && lead.stage !== 'lost' && (
                <span className="flex gap-1.5">
                  <Button size="sm" variant="soft-danger" onClick={() => void withToast(() => updateLead.mutateAsync({ id: lead.id, patch: { stage: 'lost' } }), `${lead.name} marked as Deal abandoned.`).catch(() => undefined)}>Deal abandoned</Button>
                  <Button size="sm" variant="secondary" onClick={() => void withToast(() => updateLead.mutateAsync({ id: lead.id, patch: { stage: 'won' } }), `${lead.name} marked as Deal completed.`).catch(() => undefined)}>Deal completed</Button>
                </span>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-line bg-canvas/50 p-3.5">
            <p className="text-2xs font-bold uppercase tracking-widest text-ink-faint">Next follow-up</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
              {lead.nextFollowUpDate ? (
                <>
                  <span className="text-sm font-bold">{formatDate(lead.nextFollowUpDate)}</span>
                  <FollowUpChip status={fu} />
                  {fu === 'overdue' && daysDiff !== null && <span className="text-xs font-semibold text-danger-600">{-daysDiff} {daysDiff === -1 ? 'day' : 'days'} late</span>}
                </>
              ) : (
                <span className="text-sm text-ink-soft">No follow-up scheduled</span>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void withToast(() => updateLead.mutateAsync({ id: lead.id, patch: { nextFollowUpDate: addDaysISO(today, 3) } }), `Follow-up scheduled.`).catch(() => undefined)}
              >
                <CalendarClock className="h-3.5 w-3.5" aria-hidden /> +3 days
              </Button>
            </div>
          </div>
        </div>

        {lead.notes && (
          <div className="rounded-xl border border-line bg-amber-50/60 px-4 py-3">
            <p className="text-2xs font-bold uppercase tracking-widest text-amber-700">Notes</p>
            <p className="mt-1 text-sm text-ink-soft">{lead.notes}</p>
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-bold text-ink">Timeline</p>
            <span className="text-xs text-ink-faint">{interactions.data?.length ?? 0} interaction{(interactions.data?.length ?? 0) === 1 ? '' : 's'}</span>
          </div>
          {interactions.isLoading ? (
            <div className="space-y-2"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
          ) : (interactions.data ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-ink-soft">
              No interactions logged yet. Log a call or message after every contact so the next follow-up is informed.
            </p>
          ) : (
            <ol className="relative space-y-3 border-l-2 border-line pl-4 ml-2">
              {(interactions.data ?? []).map((i) => (
                <li key={i.id} className="relative">
                  <span className="absolute -left-[26px] flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface bg-brand-50 text-brand-600" aria-hidden>
                    {iconFor(i.type)}
                  </span>
                  <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-ink-soft">{INTERACTION_TYPE_LABELS[i.type]}</span>
                      <span className="text-xs text-ink-faint">{formatDateTime(i.createdAt)}</span>
                      {i.nextFollowUpDate && <Chip tone="blue">next: {formatDate(i.nextFollowUpDate)}</Chip>}
                    </div>
                    <p className="mt-1 text-sm text-ink">{i.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        {logOpen && (
          <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-4">
            <p className="mb-3 text-sm font-bold text-ink">Log an interaction</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Type">
                <Select value={type} onChange={(e) => setType(e.target.value as InteractionType)}>
                  {(Object.keys(INTERACTION_TYPE_LABELS) as InteractionType[]).map((t) => (
                    <option key={t} value={t}>{INTERACTION_TYPE_LABELS[t]}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Next follow-up (optional)">
                <Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
              </Field>
              <Field label="Short note" required className="sm:col-span-2">
                <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was discussed? Any commitments?" />
              </Field>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setLogOpen(false)} disabled={submitting}>Cancel</Button>
              <Button onClick={submitLog} loading={submitting}>
                Save interaction <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
