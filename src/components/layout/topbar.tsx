import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Banknote,
  Bell,
  BellOff,
  BellRing,
  Check,
  LogOut,
  Menu,
  MessageSquareHeart,
  Package,
  Search,
  Settings,
  Users,
  ArrowRight,
  type LucideIcon,
} from 'lucide-react';
import { ATTENTION_GROUP_LABELS, attentionKey, type AttentionGroup, type AttentionItem } from '@/lib/calculations/attention';
import { useAttention } from '@/hooks/useAttention';
import { useWorkspace } from '@/hooks/useData';
import { useAppData } from '@/app/providers';
import { DropdownMenu, MenuItem, MenuSeparator } from '@/components/ui/dropdown';
import { Skeleton } from '@/components/ui/primitives';
import { ATTENTION_ICONS, TIME_TONE_CLASSES, attentionIconTone } from '@/components/ui/attention-visuals';
import { GlobalSearch } from './global-search';
import { cn } from '@/lib/utils';

const CRUMB_LABELS: Record<string, string> = {
  '/app': 'Overview',
  '/cash-flow': 'Cash Flow',
  '/inventory': 'Inventory',
  '/pricing': 'Pricing',
  '/sales': 'Sales',
  '/customers': 'Customer Care',
  '/notifications': 'Notifications',
  '/settings': 'Settings',
  '/admin': 'Admin',
};

type NotificationTab = 'all' | AttentionGroup;

const NOTIFICATION_TABS: Array<{ id: NotificationTab; label: string; icon: LucideIcon }> = [
  { id: 'all', label: 'All', icon: Bell },
  { id: 'money', label: ATTENTION_GROUP_LABELS.money, icon: Banknote },
  { id: 'stock', label: ATTENTION_GROUP_LABELS.stock, icon: Package },
  { id: 'sales', label: ATTENTION_GROUP_LABELS.sales, icon: Users },
  { id: 'customers', label: ATTENTION_GROUP_LABELS.customers, icon: MessageSquareHeart },
];

const TAB_EMPTY: Record<NotificationTab, { title: string; body: string }> = {
  all: {
    title: "You're all caught up",
    body: 'Overdue invoices, low stock, due follow-ups and urgent complaints will appear here.',
  },
  money: { title: 'No money alerts', body: 'Overdue invoices will appear here.' },
  stock: { title: 'Stock is healthy', body: 'Low and out-of-stock products will appear here.' },
  sales: { title: 'No follow-ups pending', body: 'Leads due for a follow-up will appear here.' },
  customers: { title: 'No urgent complaints', body: 'High-priority complaints will appear here.' },
};

export function Topbar({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAppData();
  const workspace = useWorkspace();
  const attention = useAttention();
  const [searchOpen, setSearchOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<NotificationTab>('all');
  const bellRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Close the bell with Escape and return focus to the trigger (a11y).
  useEffect(() => {
    if (!bellOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBellOpen(false);
        bellRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [bellOpen]);

  const crumb = CRUMB_LABELS[location.pathname] ?? 'Overview';

  const snoozeOne = (item: AttentionItem) => {
    const key = attentionKey(item);
    attention.snooze([key]);
    toast.success('Snoozed until tomorrow', {
      action: { label: 'Undo', onClick: () => attention.restore([key]) },
    });
  };

  const doneOne = (item: AttentionItem) => {
    const key = attentionKey(item);
    attention.markDone([item]);
    toast.success('Marked as done', {
      action: { label: 'Undo', onClick: () => attention.restoreDone([key]) },
    });
  };

  const clearToday = () => {
    const keys = attention.items.map(attentionKey);
    if (keys.length === 0) return;
    attention.snooze(keys);
    toast.success(`Cleared ${keys.length} notification${keys.length === 1 ? '' : 's'} until tomorrow`, {
      action: { label: 'Undo', onClick: () => attention.restore(keys) },
    });
  };

  const visibleItems =
    activeTab === 'all' ? attention.items : attention.items.filter((item) => item.group === activeTab);
  const emptyText = TAB_EMPTY[activeTab];
  const showPanelFooter = attention.items.length > 0 || attention.hidden.length > 0 || attention.doneItems.length > 0;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
      <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
        <button
          type="button"
          className="rounded-lg p-2 text-ink-soft hover:bg-canvas hover:text-ink lg:hidden"
          onClick={onOpenMobileNav}
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" aria-hidden />
        </button>

        <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex">
          <span className="truncate font-semibold text-ink-soft">{workspace.data?.name ?? 'Workspace'}</span>
          <span className="text-ink-faint" aria-hidden>/</span>
          <span className="truncate font-bold text-ink">{crumb}</span>
        </nav>
        <p className="truncate text-sm font-bold text-ink sm:hidden">{crumb}</p>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-9 items-center gap-2 rounded-lg border border-line bg-canvas/60 px-3 text-sm text-ink-soft transition-colors hover:bg-canvas hover:text-ink"
            aria-label="Open global search (Ctrl+K)"
          >
            <Search className="h-4 w-4" aria-hidden />
            <span className="hidden md:inline">Search…</span>
            <kbd className="hidden rounded border border-line bg-surface px-1.5 text-2xs font-semibold text-ink-faint md:inline">Ctrl K</kbd>
          </button>

          <div className="relative">
            <button
              ref={bellRef}
              type="button"
              onClick={() => setBellOpen((v) => !v)}
              className={cn(
                'relative rounded-lg p-2 text-ink-soft transition-colors hover:bg-canvas hover:text-ink',
                bellOpen && 'bg-canvas text-ink',
              )}
              aria-label={`Notifications${attention.counts.all > 0 ? ` (${attention.counts.all} need attention)` : ''}`}
              aria-haspopup="dialog"
              aria-expanded={bellOpen}
            >
              <Bell className="h-5 w-5" aria-hidden />
              {attention.urgent && attention.counts.all > 0 && (
                <span className="absolute -right-1 -top-1 h-4 w-4 animate-ping rounded-full bg-danger-500/50" aria-hidden />
              )}
              {attention.counts.all > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-500 px-1 text-[10px] font-bold text-white">
                  {attention.counts.all > 9 ? '9+' : attention.counts.all}
                </span>
              )}
            </button>
            {bellOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setBellOpen(false)} aria-hidden />
                <div
                  className="absolute right-0 z-50 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line bg-surface shadow-pop animate-panel-in"
                  role="dialog"
                  aria-label="Notifications"
                >
                  {/* Header: title, count, clear-today, filter tabs */}
                  <div className="border-b border-line px-4 pb-3 pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-2 text-sm font-bold text-ink">
                        Notifications
                        {attention.counts.all > 0 && (
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-bold',
                              attention.urgent
                                ? 'border-danger-100 bg-danger-50 text-danger-600'
                                : 'border-amber-100 bg-amber-50 text-amber-700',
                            )}
                          >
                            {attention.counts.all} to handle
                          </span>
                        )}
                      </p>
                      {attention.counts.all > 0 && (
                        <button
                          type="button"
                          onClick={clearToday}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-2xs font-bold text-ink-faint transition-colors hover:bg-canvas hover:text-danger-600"
                          title="Hide everything until tomorrow (undoable)"
                        >
                          <BellOff className="h-3 w-3" aria-hidden />
                          Clear today
                        </button>
                      )}
                    </div>
                    <div
                      className="-mx-1 mt-3 flex items-center gap-1 overflow-x-auto px-1 scrollbar-thin"
                      role="tablist"
                      aria-label="Filter notifications by area"
                    >
                      {NOTIFICATION_TABS.map((tab) => {
                        const active = activeTab === tab.id;
                        const n = tab.id === 'all' ? attention.counts.all : attention.counts[tab.id];
                        const TabIcon = tab.icon;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setActiveTab(tab.id)}
                            className={cn(
                              'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-bold transition-colors',
                              active
                                ? 'border-brand-200 bg-brand-50 text-brand-700'
                                : 'border-line bg-transparent text-ink-soft hover:bg-canvas hover:text-ink',
                            )}
                          >
                            <TabIcon className="h-3 w-3" aria-hidden />
                            {tab.label}
                            {n > 0 && (
                              <span
                                className={cn(
                                  'rounded-full border px-1.5 py-px text-[10px] leading-none',
                                  active
                                    ? 'border-brand-100 bg-brand-100 text-brand-700'
                                    : 'border-line bg-surface text-ink-faint',
                                )}
                              >
                                {n > 9 ? '9+' : n}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Items */}
                  <div className="max-h-[24rem] overflow-y-auto scrollbar-thin">
                    {attention.loading ? (
                      <div className="space-y-2 px-4 py-4">
                        {[0, 1, 2].map((i) => (
                          <Skeleton key={i} className="h-12 w-full" />
                        ))}
                      </div>
                    ) : visibleItems.length === 0 ? (
                      <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                        <span
                          className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-500"
                          aria-hidden
                        >
                          <BellRing className="h-5 w-5" />
                        </span>
                        <p className="text-sm font-bold text-ink">{emptyText.title}</p>
                        <p className="text-xs text-ink-soft">{emptyText.body}</p>
                      </div>
                    ) : (
                      visibleItems.slice(0, 20).map((item, i) => {
                        const Icon = ATTENTION_ICONS[item.kind];
                        return (
                          <div
                            key={attentionKey(item)}
                            className="group/item flex animate-item-in items-stretch border-b border-line/70 last:border-0"
                            style={{ animationDelay: `${Math.min(i, 8) * 25}ms` }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                navigate(`${item.route}?${item.searchParam}`);
                                setBellOpen(false);
                              }}
                              className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-canvas"
                            >
                              <span
                                className={cn(
                                  'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                  attentionIconTone(item.kind),
                                )}
                                aria-hidden
                              >
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-ink">{item.title}</span>
                                <span className="mt-0.5 block truncate text-xs text-ink-soft">{item.detail}</span>
                                <span className="mt-1.5 flex items-center gap-2">
                                  <span
                                    className={cn(
                                      'inline-flex items-center rounded-full border px-1.5 py-px text-2xs font-bold',
                                      TIME_TONE_CLASSES[item.timeTone],
                                    )}
                                  >
                                    {item.timeLabel}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 text-2xs font-bold text-brand-600 opacity-0 transition-opacity group-hover/item:opacity-100">
                                    {item.actionLabel}
                                    <ArrowRight className="h-3 w-3" aria-hidden />
                                  </span>
                                </span>
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => doneOne(item)}
                              className="my-auto mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-faint opacity-0 transition-all hover:bg-brand-50 hover:text-brand-600 focus-visible:opacity-100 group-hover/item:opacity-100"
                              aria-label={`Mark "${item.title}" as done`}
                              title="Mark as done — hidden until its record changes"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => snoozeOne(item)}
                              className="my-auto mr-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-faint opacity-0 transition-all hover:bg-canvas hover:text-ink focus-visible:opacity-100 group-hover/item:opacity-100"
                              aria-label={`Snooze "${item.title}" until tomorrow`}
                              title="Snooze until tomorrow"
                            >
                              <BellOff className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Footer: snoozed summary + full list link */}
                  {showPanelFooter && (
                    <>
                      {(attention.hidden.length > 0 || attention.doneItems.length > 0) && (
                        <div className="flex items-center justify-between gap-2 border-t border-line bg-canvas/60 px-4 py-2">
                          <p className="inline-flex items-center gap-1.5 text-2xs text-ink-faint">
                            <BellOff className="h-3 w-3" aria-hidden />
                            {attention.hidden.length} snoozed
                            {attention.doneItems.length > 0 && (
                              <>
                                <span aria-hidden>·</span>
                                <Check className="h-3 w-3" aria-hidden />
                                {attention.doneItems.length} done
                              </>
                            )}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              attention.restoreAll();
                              attention.restoreAllDone();
                              toast('All notifications restored');
                            }}
                            className="text-2xs font-bold text-brand-600 hover:text-brand-700"
                          >
                            Restore all
                          </button>
                        </div>
                      )}
                      {attention.items.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            navigate('/notifications');
                            setBellOpen(false);
                          }}
                          className="block w-full border-t border-line bg-canvas/50 px-4 py-2 text-center text-xs font-semibold text-brand-600 hover:bg-canvas"
                        >
                          Open the full notification center
                        </button>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          <DropdownMenu
            trigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                className="flex h-9 items-center gap-2 rounded-lg border border-line px-2 text-sm font-semibold text-ink transition-colors hover:bg-canvas"
                aria-label="User menu"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-2xs font-extrabold text-brand-700" aria-hidden>
                  {(user?.name ?? user?.email ?? '?').slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[120px] truncate md:inline">{user?.name ?? 'Account'}</span>
              </button>
            )}
          >
            {({ close }) => (
              <>
                <div className="px-3.5 py-2">
                  <p className="text-sm font-bold text-ink">{user?.name}</p>
                  {user?.email && <p className="text-xs text-ink-faint">{user.email}</p>}
                </div>
                <MenuSeparator />
                <MenuItem
                  icon={<Settings className="h-4 w-4" aria-hidden />}
                  onClick={() => {
                    close();
                    navigate('/settings');
                  }}
                >
                  Settings
                </MenuItem>
                <MenuItem
                  danger
                  icon={<LogOut className="h-4 w-4" aria-hidden />}
                  onClick={() => {
                    close();
                    void signOut();
                  }}
                >
                  Sign out
                </MenuItem>
              </>
            )}
          </DropdownMenu>
        </div>
      </div>

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </header>
  );
}
