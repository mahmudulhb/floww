import { useMemo } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Banknote,
  Package,
  Percent,
  Users,
  MessageSquareHeart,
  Bell,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { derivedStatusOf } from '@/lib/calculations/invoice';
import { stockStatus } from '@/lib/calculations/stock';
import { leadNeedsFollowUp } from '@/lib/calculations/leads';
import { todayISO } from '@/lib/date';
import { useComplaints, useInvoices, useLeads, useProducts } from '@/hooks/useData';
import { useAttention } from '@/hooks/useAttention';
import { useIsAdmin } from '@/hooks/useAdmin';
import { useAppData } from '@/app/providers';
import { cn } from '@/lib/utils';
import { FlowwLogo } from './logo';

export const NAV_ITEMS = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/cash-flow', label: 'Cash Flow', icon: Banknote, end: false },
  { to: '/inventory', label: 'Inventory', icon: Package, end: false },
  { to: '/pricing', label: 'Pricing', icon: Percent, end: false },
  { to: '/sales', label: 'Sales', icon: Users, end: false },
  { to: '/customers', label: 'Customer Care', icon: MessageSquareHeart, end: false },
  { to: '/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
] as const;

/**
 * Per-section alert counts — derived from the same pure functions the modules use,
 * so the sidebar badges can never disagree with the dashboard or the bell.
 */
// Badge hook co-located with the navigation it serves; the fast-refresh
// limitation is accepted here.
// eslint-disable-next-line react-refresh/only-export-components
export function useNavBadges(): Record<string, { count: number; tone: 'red' | 'amber' | 'blue' | 'violet' }> {
  const invoices = useInvoices();
  const products = useProducts();
  const leads = useLeads();
  const complaints = useComplaints();
  const today = todayISO();

  return useMemo(() => {
    const badges: Record<string, { count: number; tone: 'red' | 'amber' | 'blue' | 'violet' }> = {};

    let overdue = 0;
    for (const inv of invoices.data ?? []) {
      if (derivedStatusOf(inv, inv.payments, today) === 'overdue') overdue += 1;
    }
    if (overdue > 0) badges['/cash-flow'] = { count: overdue, tone: 'red' };

    let stockIssues = 0;
    for (const p of products.data ?? []) {
      if (p.archived) continue;
      if (stockStatus(p.currentStock, p.reorderLevel) !== 'in_stock') stockIssues += 1;
    }
    if (stockIssues > 0) badges['/inventory'] = { count: stockIssues, tone: 'amber' };

    let followUps = 0;
    for (const lead of leads.data ?? []) {
      if (leadNeedsFollowUp(lead, today)) followUps += 1;
    }
    if (followUps > 0) badges['/sales'] = { count: followUps, tone: 'red' };

    const openComplaints = (complaints.data ?? []).filter((c) => c.status !== 'resolved');
    const urgent = openComplaints.filter((c) => c.priority === 'urgent' || c.priority === 'high');
    // Same rule as the notification bell: only high/urgent open complaints are alerts,
    // so the badge and the bell can never show different numbers.
    if (urgent.length > 0) {
      badges['/customers'] = { count: urgent.length, tone: 'red' };
    }

    return badges;
  }, [invoices.data, products.data, leads.data, complaints.data, today]);
}

const BADGE_TONES: Record<'red' | 'amber' | 'blue' | 'violet', string> = {
  red: 'bg-danger-500 text-white',
  amber: 'bg-amber-100 text-amber-700',
  blue: 'bg-info-100 text-info-500',
  violet: 'bg-violet-100 text-violet-700',
};

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const moduleBadges = useNavBadges();
  // The admin entry appears only for accounts listed in public.admins.
  const { isAdmin } = useIsAdmin();
  // Live notification total for the Notifications entry — same engine as the
  // bell, so the badge, the bell and the page can never disagree.
  const attention = useAttention();
  const badges =
    attention.counts.all > 0
      ? {
          ...moduleBadges,
          '/notifications': { count: attention.counts.all, tone: attention.urgent ? ('red' as const) : ('blue' as const) },
        }
      : moduleBadges;

  return (
    <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-4" aria-label="Main navigation">
      <p className="px-2 pb-2 text-2xs font-bold uppercase tracking-widest text-ink-faint">Workspace</p>
      <ul className="space-y-0.5">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => {
          const badge = badges[to];
          return (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-ink-soft hover:bg-canvas hover:text-ink',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-brand-500' : 'text-ink-faint')} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {badge && (
                      <span
                        className={cn(
                          'flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold',
                          BADGE_TONES[badge.tone],
                          isActive && 'ring-2 ring-brand-100',
                        )}
                        aria-label={`${badge.count} need${badge.count === 1 ? 's' : ''} attention in ${label}`}
                      >
                        {badge.count > 9 ? '9+' : badge.count}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            </li>
          );
        })}
      </ul>

      {/* Admin area — entry exists only for accounts in public.admins. */}
      {isAdmin && (
        <>
          <p className="mt-4 px-2 pb-2 text-2xs font-bold uppercase tracking-widest text-ink-faint">Admin</p>
          <ul className="space-y-0.5">
            <li>
              <NavLink
                to="/admin"
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-ink-soft hover:bg-canvas hover:text-ink',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <ShieldCheck className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-brand-500' : 'text-ink-faint')} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">User accounts</span>
                  </>
                )}
              </NavLink>
            </li>
          </ul>
        </>
      )}
    </nav>
  );
}

/** Desktop sidebar (fixed, collapsible) / mobile drawer. */
export function Sidebar({
  workspaceName,
  userName,
  userEmail,
  mobileOpen,
  onCloseMobile,
  userMenu,
}: {
  workspaceName: string;
  userName: string;
  userEmail: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userMenu?: React.ReactNode;
}) {
  const { demo } = useAppData();
  return (
    <>
      {/* Mobile drawer */}
      <div
        className={cn(
          'fixed inset-0 z-40 bg-ink/45 lg:hidden transition-opacity',
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r border-line bg-surface transition-transform lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Sidebar"
      >
        <div className="flex items-center justify-between px-4 pt-5">
          <FlowwLogo />
          <button
            type="button"
            className="rounded-lg p-1.5 text-ink-faint hover:bg-canvas hover:text-ink lg:hidden"
            onClick={onCloseMobile}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mx-3 mt-4 rounded-lg border border-line bg-canvas/70 px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-widest text-ink-faint">
            Workspace
            {demo && (
              <span
                className="rounded bg-amber-100 px-1.5 py-px text-[9px] font-extrabold tracking-normal text-amber-700"
                title="Client-side sample workspace — nothing is sent to a server"
              >
                DEMO
              </span>
            )}
          </p>
          <p className="mt-0.5 truncate text-sm font-bold text-ink" title={workspaceName}>
            {workspaceName}
          </p>
        </div>

        <SidebarNav onNavigate={onCloseMobile} />

        <div className="border-t border-line px-3 py-3">
          {userMenu}
          <p className="mt-1 px-2 text-xs font-bold text-ink">{userName}</p>
          {userEmail && <p className="px-2 text-2xs text-ink-faint">{userEmail}</p>}
        </div>
      </aside>
    </>
  );
}
