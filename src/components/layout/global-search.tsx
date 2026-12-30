import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import {
  Search,
  CornerDownLeft,
  FileText,
  Package,
  Users,
  MessageSquareHeart,
  UserRound,
  LayoutDashboard,
  Banknote,
  Percent,
  ArrowRight,
  History,
  Settings,
} from 'lucide-react';
import { globalSearch, type SearchResultItem } from '@/lib/calculations/search';
import { useAppData } from '@/app/providers';
import { useCustomers, useComplaints, useInvoices, useLeads, useProducts } from '@/hooks/useData';
import { cn } from '@/lib/utils';

/** Quick jumps shown before the user types anything. */
const QUICK_JUMPS = [
  { label: 'Overview', hint: 'What needs attention today', to: '/app', icon: LayoutDashboard },
  { label: 'Cash Flow', hint: 'Invoices and payments', to: '/cash-flow', icon: Banknote },
  { label: 'Inventory', hint: 'Stock and reorder list', to: '/inventory', icon: Package },
  { label: 'Pricing', hint: 'Margin calculator and scenarios', to: '/pricing', icon: Percent },
  { label: 'Sales', hint: 'Lead pipeline and follow-ups', to: '/sales', icon: Users },
  { label: 'Customer Care', hint: 'Complaint inbox and customers', to: '/customers', icon: MessageSquareHeart },
  { label: 'Settings', hint: 'Workspace, data mode, shortcuts', to: '/settings', icon: Settings },
] as const;

/* ------------------------- Recent searches (local) ------------------------ */

const RECENT_KEY = 'floww.search.recent.v1';
const RECENT_LIMIT = 4;

type RecentEntry = {
  type: SearchResultItem['type'];
  id: string;
  title: string;
  subtitle: string;
  route: string;
};

/** Reads the recent list from localStorage — tolerant of corrupt or old data. */
function readRecents(): RecentEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is RecentEntry =>
          Boolean(e) && typeof e === 'object' && typeof (e as RecentEntry).route === 'string' && typeof (e as RecentEntry).title === 'string',
      )
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

/** Moves an entry to the front (deduped) and persists the new list. */
function pushRecent(entry: RecentEntry): RecentEntry[] {
  const next = [entry, ...readRecents().filter((e) => e.route !== entry.route)].slice(0, RECENT_LIMIT);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable — recents are a nicety, never a blocker
  }
  return next;
}

const RECENT_ICONS: Record<SearchResultItem['type'], typeof Search> = {
  customer: UserRound,
  invoice: FileText,
  product: Package,
  lead: Users,
  complaint: MessageSquareHeart,
};

/** Cmd/Ctrl+K global search over customers, invoices, products, leads and complaints. */
export function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ready } = useAppData();
  const customers = useCustomers();
  const invoices = useInvoices();
  const products = useProducts();
  const leads = useLeads();
  const complaints = useComplaints();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recents, setRecents] = useState<RecentEntry[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setRecents(readRecents());
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const results = useMemo(() => {
    if (!ready) return globalSearch({ query: '', customers: [], invoices: [], products: [], leads: [], complaints: [] });
    return globalSearch({
      query,
      customers: customers.data ?? [],
      invoices: invoices.data ?? [],
      products: products.data ?? [],
      leads: leads.data ?? [],
      complaints: complaints.data ?? [],
    });
  }, [query, ready, customers.data, invoices.data, products.data, leads.data, complaints.data]);

  const flatGroups = useMemo(() => {
    const groups: Array<{ label: string; icon: typeof Search; items: SearchResultItem[] }> = [
      { label: 'Customers', icon: UserRound, items: results.customers },
      { label: 'Invoices', icon: FileText, items: results.invoices },
      { label: 'Products', icon: Package, items: results.products },
      { label: 'Leads', icon: Users, items: results.leads },
      { label: 'Complaints', icon: MessageSquareHeart, items: results.complaints },
    ];
    return groups.filter((g) => g.items.length > 0);
  }, [results]);

  const flatItems = useMemo(() => flatGroups.flatMap((g) => g.items), [flatGroups]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, flatItems.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter' && flatItems[activeIndex]) {
        navigate(flatItems[activeIndex].route);
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, flatItems, activeIndex, navigate, onClose]);

  if (!open) return null;

  let runningIndex = -1;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 pt-[12vh]" role="presentation">
      <div className="absolute inset-0 bg-ink/45 animate-overlay-in" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
        className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-pop animate-panel-in"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search className="h-5 w-5 shrink-0 text-ink-faint" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search customers, invoices, products, leads…"
            className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-faint"
            aria-label="Search query"
          />
          <kbd className="hidden rounded border border-line bg-canvas px-1.5 py-0.5 text-2xs font-semibold text-ink-faint sm:block">ESC</kbd>
        </div>
        <div className="max-h-[46vh] overflow-y-auto scrollbar-thin py-2">
          {query.trim() === '' && recents.length > 0 && (
            <div className="px-2 py-1">
              <p className="flex items-center gap-1.5 px-2 pb-1.5 pt-1 text-2xs font-bold uppercase tracking-widest text-ink-faint">
                <History className="h-3 w-3" aria-hidden /> Recent
              </p>
              {recents.map((entry) => {
                const Icon = RECENT_ICONS[entry.type] ?? FileText;
                return (
                  <button
                    key={entry.route}
                    type="button"
                    onClick={() => {
                      setRecents(pushRecent(entry));
                      navigate(entry.route);
                      onClose();
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-brand-50"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-ink-soft" aria-hidden>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{entry.title}</span>
                      <span className="block truncate text-xs text-ink-soft">{entry.subtitle}</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
                  </button>
                );
              })}
            </div>
          )}
          {query.trim() === '' && (
            <div className="px-2 py-1">
              <p className="px-2 pb-1.5 pt-1 text-2xs font-bold uppercase tracking-widest text-ink-faint">Jump to</p>
              {QUICK_JUMPS.map(({ label, hint, to, icon: Icon }) => (
                <button
                  key={to}
                  type="button"
                  onClick={() => {
                    navigate(to);
                    onClose();
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-brand-50"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-brand-500" aria-hidden>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{label}</span>
                    <span className="block truncate text-xs text-ink-soft">{hint}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
                </button>
              ))}
              <p className="px-2 pb-1 pt-3 text-center text-2xs text-ink-faint">
                Or type to search customers, invoices, products, leads and complaints.
              </p>
            </div>
          )}
          {query.trim() !== '' && flatItems.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-ink-faint">No matches for “{query}”.</p>
          )}
          {flatGroups.map((group) => (
            <div key={group.label} className="mb-1">
              <p className="px-4 pb-1 pt-2 text-2xs font-bold uppercase tracking-widest text-ink-faint">{group.label}</p>
              {group.items.map((item) => {
                runningIndex += 1;
                const idx = runningIndex;
                return (
                  <button
                    key={item.type + item.id}
                    type="button"
                    onClick={() => {
                      setRecents(pushRecent({ type: item.type, id: item.id, title: item.title, subtitle: item.subtitle, route: item.route }));
                      navigate(item.route);
                      onClose();
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={cn(
                      'flex w-full items-center gap-3 px-4 py-2 text-left transition-colors',
                      idx === activeIndex && 'bg-brand-50',
                    )}
                  >
                    <group.icon className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{item.title}</span>
                      <span className="block truncate text-xs text-ink-soft">{item.subtitle}</span>
                    </span>
                    {idx === activeIndex && <CornerDownLeft className="h-4 w-4 shrink-0 text-brand-500" aria-hidden />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line bg-canvas/50 px-4 py-2">
          <span className="flex items-center gap-1.5 text-2xs text-ink-faint">
            <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-semibold">↑↓</kbd> navigate
            <kbd className="ml-1.5 rounded border border-line bg-surface px-1.5 py-0.5 font-semibold">↵</kbd> open
            <kbd className="ml-1.5 rounded border border-line bg-surface px-1.5 py-0.5 font-semibold">Esc</kbd> close
          </span>
          <span className="text-2xs text-ink-faint">{flatItems.length > 0 ? `${flatItems.length} result${flatItems.length === 1 ? '' : 's'}` : 'Search across every module'}</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
