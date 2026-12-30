import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { toast } from 'sonner';
import {
  ArrowRight,
  Banknote,
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  MessageSquareHeart,
  Package,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {
  ATTENTION_GROUP_LABELS,
  attentionKey,
  splitAttentionBySeverity,
  type AttentionGroup,
  type AttentionItem,
} from '@/lib/calculations/attention';
import { useAttention } from '@/hooks/useAttention';
import { ATTENTION_ICONS, TIME_TONE_CLASSES, attentionIconTone } from '@/components/ui/attention-visuals';
import { Card, CardBody, CardHeader, Chip, EmptyState, PageHeader, Skeleton } from '@/components/ui/primitives';
import { DropdownMenu, MenuItem, MenuSeparator } from '@/components/ui/dropdown';
import { cn } from '@/lib/utils';

type NotificationTab = 'all' | AttentionGroup;

const TABS: Array<{ id: NotificationTab; label: string; icon: LucideIcon }> = [
  { id: 'all', label: 'All', icon: Bell },
  { id: 'money', label: ATTENTION_GROUP_LABELS.money, icon: Banknote },
  { id: 'stock', label: ATTENTION_GROUP_LABELS.stock, icon: Package },
  { id: 'sales', label: ATTENTION_GROUP_LABELS.sales, icon: Users },
  { id: 'customers', label: ATTENTION_GROUP_LABELS.customers, icon: MessageSquareHeart },
];

const SNOOZE_OPTIONS = [
  { days: 1, label: 'Until tomorrow' },
  { days: 3, label: 'For 3 days' },
  { days: 7, label: 'For a week' },
] as const;

/**
 * The full notification center. The bell stays the quick glance; this page is
 * the complete, manageable list — same engine (useAttention), same keys, so
 * snoozing or marking done here updates the bell and the Overview card instantly.
 *
 * Two kinds of dismissal, both record-free:
 *  - Snooze: hides until a date (tomorrow / 3 days / a week) — returns automatically.
 *  - Done: hides until the underlying record changes (payment, restock, new
 *    follow-up, resolution) — a changed state alerts again because it is new.
 */
export function NotificationsPage() {
  usePageTitle('Notifications');
  const navigate = useNavigate();
  const attention = useAttention();
  const [tab, setTab] = useState<NotificationTab>('all');
  const [snoozedOpen, setSnoozedOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);

  const listed = useMemo(
    () => (tab === 'all' ? attention.items : attention.items.filter((item) => item.group === tab)),
    [attention.items, tab],
  );
  const { critical, attention: attentionSection } = useMemo(() => splitAttentionBySeverity(listed), [listed]);

  const snoozeItems = (items: readonly AttentionItem[], days: number) => {
    if (items.length === 0) return;
    const keys = items.map(attentionKey);
    attention.snooze(keys, days);
    const label = SNOOZE_OPTIONS.find((o) => o.days === days)?.label ?? `${days} days`;
    toast.success(`Snoozed ${items.length === 1 ? '1 notification' : `${items.length} notifications`} ${label}`, {
      action: { label: 'Undo', onClick: () => attention.restore(keys) },
    });
  };

  const markDoneItems = (items: readonly AttentionItem[]) => {
    if (items.length === 0) return;
    const keys = items.map(attentionKey);
    attention.markDone(items);
    toast.success(`Marked ${items.length === 1 ? '1 notification' : `${items.length} notifications`} as done`, {
      action: { label: 'Undo', onClick: () => attention.restoreDone(keys) },
    });
  };

  const mutedLabels = attention.mutedGroups.map((g) => ATTENTION_GROUP_LABELS[g]).join(', ');

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          listed.length > 0 ? (
            <button
              type="button"
              onClick={() => snoozeItems(listed, 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink-soft transition-colors hover:bg-canvas hover:text-ink"
              title="Hide every listed notification until tomorrow (undoable)"
            >
              <BellOff className="h-3.5 w-3.5" aria-hidden />
              Snooze all ({listed.length})
            </button>
          ) : undefined
        }
      />

      {/* Filter tabs */}
      <div className="mb-5 flex items-center gap-1.5 overflow-x-auto scrollbar-thin pb-1" role="tablist" aria-label="Filter notifications by area">
        {TABS.map((t) => {
          const active = tab === t.id;
          const n = t.id === 'all' ? attention.counts.all : attention.counts[t.id];
          const TabIcon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors',
                active
                  ? 'border-brand-200 bg-brand-50 text-brand-700'
                  : 'border-line bg-surface text-ink-soft hover:bg-canvas hover:text-ink',
              )}
            >
              <TabIcon className="h-3.5 w-3.5" aria-hidden />
              {t.label}
              {n > 0 && (
                <span
                  className={cn(
                    'rounded-full border px-1.5 py-px text-[10px] leading-none',
                    active ? 'border-brand-100 bg-brand-100 text-brand-700' : 'border-line bg-canvas text-ink-faint',
                  )}
                >
                  {n > 9 ? '9+' : n}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Muted areas notice */}
      {attention.mutedGroups.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line bg-canvas/60 px-4 py-3 text-sm text-ink-soft">
          <BellOff className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
          <span>
            <strong className="font-bold text-ink">{mutedLabels}</strong> notifications are muted.
          </span>
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-brand-600 hover:text-brand-700"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden /> Manage
          </button>
        </div>
      )}

      {attention.loading ? (
        <Card>
          <CardBody className="space-y-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </CardBody>
        </Card>
      ) : listed.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<BellRing className="h-6 w-6" aria-hidden />}
              title={tab === 'all' ? "You're all caught up" : `No ${TABS.find((t) => t.id === tab)?.label.toLowerCase()} notifications`}
            />
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-6">
          {critical.length > 0 && (
            <section aria-label="Critical notifications">
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-danger-600">Critical</h2>
                <Chip tone="red">{critical.length}</Chip>
              </div>
              <div className="space-y-2">
                {critical.map((item) => (
                  <NotificationRow key={attentionKey(item)} item={item} onSnooze={snoozeItems} onDone={markDoneItems} />
                ))}
              </div>
            </section>
          )}

          {attentionSection.length > 0 && (
            <section aria-label="Needs attention">
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-ink">Needs attention</h2>
                <Chip tone="amber">{attentionSection.length}</Chip>
              </div>
              <div className="space-y-2">
                {attentionSection.map((item) => (
                  <NotificationRow key={attentionKey(item)} item={item} onSnooze={snoozeItems} onDone={markDoneItems} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Snoozed management */}
      {attention.hidden.length > 0 && (
        <Card className="mt-6">
          <CardHeader
            title={
              <button
                type="button"
                onClick={() => setSnoozedOpen((v) => !v)}
                className="flex items-center gap-2 text-left"
                aria-expanded={snoozedOpen}
              >
                <BellOff className="h-4 w-4 text-ink-faint" aria-hidden />
                Snoozed ({attention.hidden.length})
                <span className="text-xs font-semibold text-ink-faint">
                  {snoozedOpen ? 'Hide' : 'Show'}
                </span>
              </button>
            }
            actions={
              <button
                type="button"
                onClick={() => {
                  attention.restoreAll();
                  toast('All notifications restored');
                }}
                className="text-xs font-bold text-brand-600 hover:text-brand-700"
              >
                Restore all
              </button>
            }
          />
          {snoozedOpen && (
            <CardBody className="space-y-2">
              {attention.hidden.map((item) => {
                const Icon = ATTENTION_ICONS[item.kind];
                return (
                  <div
                    key={attentionKey(item)}
                    className="flex items-center gap-3 rounded-xl border border-line bg-canvas/50 px-3.5 py-2.5"
                  >
                    <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', attentionIconTone(item.kind))} aria-hidden>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink-soft">{item.title}</span>
                      <span className="block truncate text-xs text-ink-faint">{item.detail}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => attention.restore([attentionKey(item)])}
                      className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1 text-2xs font-bold text-ink-soft transition-colors hover:bg-canvas hover:text-ink"
                    >
                      Restore
                    </button>
                  </div>
                );
              })}
            </CardBody>
          )}
        </Card>
      )}

      {/* Done management — dismissed until the record changes */}
      {attention.doneItems.length > 0 && (
        <Card className={attention.hidden.length > 0 ? 'mt-3' : 'mt-6'}>
          <CardHeader
            title={
              <button
                type="button"
                onClick={() => setDoneOpen((v) => !v)}
                className="flex items-center gap-2 text-left"
                aria-expanded={doneOpen}
              >
                <CheckCheck className="h-4 w-4 text-ink-faint" aria-hidden />
                Done ({attention.doneItems.length})
                <span className="text-xs font-semibold text-ink-faint">
                  {doneOpen ? 'Hide' : 'Show'}
                </span>
              </button>
            }
            actions={
              <button
                type="button"
                onClick={() => {
                  attention.restoreAllDone();
                  toast('All done notifications restored');
                }}
                className="text-xs font-bold text-brand-600 hover:text-brand-700"
              >
                Restore all
              </button>
            }
          />
          {doneOpen && (
            <CardBody className="space-y-2">
              {attention.doneItems.map((item) => {
                const Icon = ATTENTION_ICONS[item.kind];
                return (
                  <div
                    key={attentionKey(item)}
                    className="flex items-center gap-3 rounded-xl border border-line bg-canvas/50 px-3.5 py-2.5"
                  >
                    <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', attentionIconTone(item.kind))} aria-hidden>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink-soft">{item.title}</span>
                      <span className="block truncate text-xs text-ink-faint">{item.detail}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => attention.restoreDone([attentionKey(item)])}
                      className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1 text-2xs font-bold text-ink-soft transition-colors hover:bg-canvas hover:text-ink"
                    >
                      Restore
                    </button>
                  </div>
                );
              })}
            </CardBody>
          )}
        </Card>
      )}
    </>
  );
}

/** One notification row: navigate on click, Done + snooze actions on the right. */
function NotificationRow({
  item,
  onSnooze,
  onDone,
}: {
  item: AttentionItem;
  onSnooze: (items: readonly AttentionItem[], days: number) => void;
  onDone: (items: readonly AttentionItem[]) => void;
}) {
  const navigate = useNavigate();
  const Icon = ATTENTION_ICONS[item.kind];

  return (
    /* relative + hover/focus-within z-20: the entry animation gives each row its
       own stacking context, so without raising the row while its menu is open,
       later rows would paint over the dropdown. */
    <div className="group/row relative z-0 flex animate-item-in items-stretch rounded-xl border border-line bg-surface transition-all hover:z-20 hover:border-brand-200 hover:shadow-soft focus-within:z-20">
      <button
        type="button"
        onClick={() => navigate(`${item.route}?${item.searchParam}`)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3.5 py-2.5 text-left"
      >
        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', attentionIconTone(item.kind))} aria-hidden>
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-bold text-ink">{item.title}</span>
            <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-2xs font-bold', TIME_TONE_CLASSES[item.timeTone])}>
              {item.timeLabel}
            </span>
            <span className="hidden shrink-0 rounded-full border border-line bg-canvas px-2 py-0.5 text-2xs font-bold text-ink-faint sm:inline-flex">
              {ATTENTION_GROUP_LABELS[item.group]}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-ink-soft">{item.detail}</span>
        </span>
        <span className="hidden shrink-0 items-center gap-1 text-xs font-bold text-brand-600 group-hover/row:inline-flex sm:inline-flex">
          {item.actionLabel}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </button>

      <button
        type="button"
        onClick={() => onDone([item])}
        className="my-auto mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-brand-50 hover:text-brand-600"
        aria-label={`Mark "${item.title}" as done`}
        title="Mark as done — hidden until its record changes"
      >
        <Check className="h-4 w-4" aria-hidden />
      </button>

      <DropdownMenu
        trigger={({ toggle }) => (
          <button
            type="button"
            onClick={toggle}
            className="my-auto mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-canvas hover:text-ink"
            aria-label={`Snooze "${item.title}"`}
            title="Snooze this notification"
          >
            <BellOff className="h-4 w-4" aria-hidden />
          </button>
        )}
      >
        {({ close }) => (
          <>
            <p className="px-3.5 pb-1 pt-1.5 text-2xs font-bold uppercase tracking-widest text-ink-faint">Snooze</p>
            {SNOOZE_OPTIONS.map((option) => (
              <MenuItem
                key={option.days}
                icon={<BellOff className="h-4 w-4" aria-hidden />}
                onClick={() => {
                  close();
                  onSnooze([item], option.days);
                }}
              >
                {option.label}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem
              danger
              icon={<ArrowRight className="h-4 w-4" aria-hidden />}
              onClick={() => {
                close();
                navigate(`${item.route}?${item.searchParam}`);
              }}
            >
              {item.actionLabel}
            </MenuItem>
          </>
        )}
      </DropdownMenu>
    </div>
  );
}
