import { useMoney } from '@/hooks/useMoney';
import { useEffect, useMemo, useState } from 'react';
import { Wand2, Save, CircleCheck, CircleDashed, Clock3 } from 'lucide-react';
import { toast } from 'sonner';
import type { Complaint, ComplaintStatus, Customer, InvoiceWithRelations } from '@/types';
import { draftReply, REPLY_TONE_LABELS, type ReplyTone } from '@/lib/calculations/reply';
import { COMPLAINT_CATEGORY_LABELS, COMPLAINT_PRIORITY_LABELS, COMPLAINT_STATUS_LABELS } from '@/lib/calculations/complaints';
import { derivedStatusOf } from '@/lib/calculations/invoice';


import { formatDate, formatDateTime, todayISO } from '@/lib/date';
import { useUpdateComplaint, withToast } from '@/hooks/useData';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Select, Textarea, Input } from '@/components/ui/inputs';
import { CategoryChip, ComplaintStatusChip, PriorityChip } from '@/components/ui/status-chips';
import { CopyReplyButton } from './reply-drafter';
import { computeInvoiceTotals } from '@/lib/calculations/invoice';

/**
 * Complaint workspace: update category/priority/status, draft an editable reply
 * in three tones, and see the customer's invoice history when linked.
 * Nothing is ever sent automatically — the draft is copy-and-paste by design.
 */
export function ComplaintDetailDialog({
  open,
  onClose,
  complaint,
  customers,
  invoices,
  workspaceName,
}: {
  open: boolean;
  onClose: () => void;
  complaint: Complaint | null;
  customers: Customer[];
  invoices: InvoiceWithRelations[];
  workspaceName: string;
}) {
  const updateComplaint = useUpdateComplaint();
  const { fmt } = useMoney();
  const [tone, setTone] = useState<ReplyTone>('apologetic');
  const [resolution, setResolution] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [reply, setReply] = useState('');
  const [status, setStatus] = useState<ComplaintStatus>('new');
  const [category, setCategory] = useState(complaint?.category ?? 'other');
  const [priority, setPriority] = useState(complaint?.priority ?? 'normal');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !complaint) return;
    setTone('apologetic');
    setResolution('');
    setResolutionNote(complaint.resolutionNote ?? '');
    setReply(complaint.replyDraft ?? '');
    setStatus(complaint.status);
    setCategory(complaint.category);
    setPriority(complaint.priority);
  }, [open, complaint]);

  const linkedCustomer = useMemo(
    () => (complaint?.customerId ? customers.find((c) => c.id === complaint.customerId) ?? null : null),
    [complaint, customers],
  );

  const customerInvoices = useMemo(() => {
    if (!linkedCustomer) return [];
    return invoices.filter((inv) => inv.customerId === linkedCustomer.id).map((inv) => {
      const totals = computeInvoiceTotals(inv);
      return { invoice: inv, status: derivedStatusOf(inv, inv.payments, todayISO()), total: totals.total };
    });
  }, [linkedCustomer, invoices]);

  if (!complaint) return null;

  const generate = () => {
    const text = draftReply({
      tone,
      category,
      priority,
      customerName: linkedCustomer?.name ?? complaint.customerName,
      message: complaint.message,
      resolution: resolution.trim() || null,
      businessName: workspaceName,
    });
    setReply(text);
    toast.info('Draft generated — it is a starting point. Edit it, then copy and send it yourself.');
  };

  const patch = async (updates: { status?: ComplaintStatus; replyDraft?: string | null; resolutionNote?: string | null; category?: typeof category; priority?: typeof priority }) => {
    setSaving(true);
    try {
      await withToast(() => updateComplaint.mutateAsync({ id: complaint.id, patch: updates }), 'Complaint updated.');
      if (updates.status) setStatus(updates.status);
    } catch {
      // toast shown
    } finally {
      setSaving(false);
    }
  };

  const statusButtons: Array<{ value: ComplaintStatus; label: string; icon: typeof CircleCheck }> = [
    { value: 'new', label: COMPLAINT_STATUS_LABELS.new, icon: CircleDashed },
    { value: 'in_progress', label: COMPLAINT_STATUS_LABELS.in_progress, icon: Clock3 },
    { value: 'waiting_customer', label: COMPLAINT_STATUS_LABELS.waiting_customer, icon: Clock3 },
    { value: 'resolved', label: COMPLAINT_STATUS_LABELS.resolved, icon: CircleCheck },
  ];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Feedback from ${complaint.customerName}`}
      description={`Received ${formatDateTime(complaint.createdAt)}${complaint.assignedTo ? ` · assigned to ${complaint.assignedTo}` : ''}`}
      size="xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>Close</Button>
            <Button
              onClick={() =>
                patch({
                  status,
                  replyDraft: reply.trim() || null,
                  resolutionNote: resolutionNote.trim() || null,
                  category,
                  priority,
                })
              }
              loading={saving}
            >
              <Save className="h-4 w-4" aria-hidden /> Save changes
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Message + classification */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="rounded-xl border border-line bg-canvas/50 p-4">
            <p className="text-2xs font-bold uppercase tracking-widest text-ink-faint">Customer message</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-ink">“{complaint.message}”</p>
          </div>
          <div className="space-y-3 rounded-xl border border-line p-4">
            <p className="text-2xs font-bold uppercase tracking-widest text-ink-faint">Classification</p>
            <div className="flex flex-wrap gap-1.5">
              <CategoryChip category={complaint.category} />
              <PriorityChip priority={complaint.priority} />
              <ComplaintStatusChip status={complaint.status} />
              {!complaint.flagged && <span className="text-2xs text-ink-faint">not flagged as complaint</span>}
            </div>
            {complaint.matchedRules && complaint.matchedRules.length > 0 && (
              <details className="group">
                <summary className="cursor-pointer text-xs font-bold text-brand-600 hover:text-brand-700">
                  Why flagged? ({complaint.matchedRules.length} matched rule{complaint.matchedRules.length === 1 ? '' : 's'})
                </summary>
                <ul className="mt-1.5 space-y-1">
                  {complaint.matchedRules.map((rule) => (
                    <li key={rule} className="text-xs text-ink-soft">• {rule}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>

        {/* Editable triage */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              {(Object.keys(COMPLAINT_CATEGORY_LABELS) as Array<Complaint['category']>).map((c) => (
                <option key={c} value={c}>{COMPLAINT_CATEGORY_LABELS[c]}</option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}>
              {(Object.keys(COMPLAINT_PRIORITY_LABELS) as Array<Complaint['priority']>).map((p) => (
                <option key={p} value={p}>{COMPLAINT_PRIORITY_LABELS[p]}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value as ComplaintStatus)}>
              {statusButtons.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          {statusButtons
            .filter((s) => s.value !== status)
            .map((s) => (
              <Button
                key={s.value}
                size="sm"
                variant={s.value === 'resolved' ? 'secondary' : 'outline'}
                onClick={() =>
                  void patch({
                    status: s.value,
                    // Resolving records the current resolution note in one step.
                    ...(s.value === 'resolved' ? { resolutionNote: resolutionNote.trim() || null } : {}),
                  })
                }
              >
                <s.icon className="h-3.5 w-3.5" aria-hidden /> Mark {s.label.toLowerCase()}
              </Button>
            ))}
        </div>

        {/* Internal record of what was actually done — never included in the customer reply. */}
        <Field
          label="Resolution note (internal)"
          hint="What was actually done, kept on record and shown in the customer history. It is NOT added to the reply draft."
        >
          <Textarea
            rows={2}
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            placeholder="e.g. Replacement dispatched on 27 Dec by courier; return pickup arranged for the cracked plate."
          />
        </Field>

        {/* Reply drafting */}
        <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
            <Wand2 className="h-4 w-4 text-brand-500" aria-hidden /> Draft a reply
          </p>
          <div className="grid gap-3 sm:grid-cols-[160px_1fr_auto] sm:items-end">
            <Field label="Tone">
              <Select value={tone} onChange={(e) => setTone(e.target.value as ReplyTone)}>
                {(Object.keys(REPLY_TONE_LABELS) as ReplyTone[]).map((t) => (
                  <option key={t} value={t}>{REPLY_TONE_LABELS[t]}</option>
                ))}
              </Select>
            </Field>
            <Field label="What we will do (optional)" hint="Only concrete commitments go in the reply — no invented promises.">
              <Input
                placeholder="e.g. send a replacement within two days"
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
              />
            </Field>
            <Button variant="secondary" onClick={generate} className="h-[38px]">
              Generate draft
            </Button>
          </div>

          <div className="mt-4">
            <Field
              label="Reply draft (edit freely)"
              hint="Template-based draft that needs human review before you send it."
            >
              <Textarea rows={8} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Click “Generate draft”, or write your own reply here…" />
            </Field>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <CopyReplyButton text={reply} />
              <Button
                variant="secondary"
                onClick={() => void patch({ replyDraft: reply.trim() || null, status: reply.trim() && status === 'new' ? 'in_progress' : status })}
                disabled={!reply.trim()}
                loading={saving}
              >
                Save draft{status === 'new' && reply.trim() ? ' + mark in progress' : ''}
              </Button>
            </div>
          </div>
        </div>

        {/* Customer history */}
        {linkedCustomer && (
          <div className="rounded-xl border border-line p-4">
            <p className="mb-2 text-sm font-bold text-ink">Customer history — {linkedCustomer.name}</p>
            {linkedCustomer.phone && <p className="text-xs text-ink-soft">Phone: {linkedCustomer.phone}{linkedCustomer.company ? ` · ${linkedCustomer.company}` : ''}</p>}
            <p className="mt-2 text-xs font-bold uppercase tracking-wide text-ink-faint">Invoices</p>
            {customerInvoices.length === 0 ? (
              <p className="mt-1 text-sm text-ink-soft">No invoices for this customer yet.</p>
            ) : (
              <ul className="mt-1.5 space-y-1.5">
                {customerInvoices.map(({ invoice, status: invStatus, total }) => (
                  <li key={invoice.id} className="flex flex-wrap items-center gap-x-3 text-sm">
                    <span className="font-semibold text-ink">{invoice.number}</span>
                    <span className="text-ink-soft">{formatDate(invoice.issueDate)}</span>
                    <span className="tabular-nums font-semibold">{fmt(total)}</span>
                    <span className="text-xs capitalize text-ink-faint">{invStatus}</span>
                  </li>
                ))}
              </ul>
            )}
            {complaint.resolutionNote && (
              <>
                <p className="mt-3 text-xs font-bold uppercase tracking-wide text-ink-faint">Resolution note</p>
                <p className="mt-1 text-sm text-ink-soft">{complaint.resolutionNote}</p>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
