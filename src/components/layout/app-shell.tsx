import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAppData } from '@/app/providers';
import { useWorkspace } from '@/hooks/useData';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';
import { DropdownMenu, MenuItem, MenuSeparator } from '@/components/ui/dropdown';
import { CloudOff, LogOut, Settings } from 'lucide-react';
import { Skeleton } from '@/components/ui/primitives';

/** Authenticated app shell: sidebar + topbar + routed page. */
export function AppShell() {
  const { user, signOut, ready, error } = useAppData();
  const online = useOnlineStatus();
  const workspace = useWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // "G" then a key jumps between modules — never fires while typing.
  useEffect(() => {
    let pendingG = false;
    let timer: number | undefined;
    const routes: Record<string, string> = {
      o: '/app',
      c: '/cash-flow',
      i: '/inventory',
      p: '/pricing',
      s: '/sales',
      u: '/customers',
      n: '/notifications',
      ',': '/settings',
    };
    const isTyping = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTyping(e.target)) {
        pendingG = false;
        window.clearTimeout(timer);
        return;
      }
      const key = e.key.toLowerCase();
      if (pendingG) {
        pendingG = false;
        window.clearTimeout(timer);
        const route = routes[key];
        if (route) {
          e.preventDefault();
          navigate(route);
        }
      } else if (key === 'g') {
        pendingG = true;
        timer = window.setTimeout(() => {
          pendingG = false;
        }, 1400);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
    };
  }, [navigate]);

  // Supabase unreachable / auth failed: an explicit, retryable error screen —
  // never an infinite skeleton.
  if (!ready && error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-6">
        <div
          role="alert"
          className="w-full max-w-md rounded-xl border border-danger-100 bg-surface p-6 text-center shadow-soft"
        >
          <p className="text-sm font-bold text-danger-600">Could not reach your workspace</p>
          <p className="mt-1 break-words text-sm text-ink-soft">
            {error} — check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-brand-600"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!ready || workspace.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="w-full max-w-sm space-y-4 px-6">
          <Skeleton className="h-10 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
          <p className="pt-2 text-center text-sm text-ink-soft">Loading your workspace…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas">
      <Sidebar
        workspaceName={workspace.data?.name ?? 'Workspace'}
        userName={user?.name ?? 'Owner'}
        userEmail={user?.email || null}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        userMenu={
          <DropdownMenu
            align="start"
            className="bottom-full left-0 right-auto mb-1.5 top-auto"
            trigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                className="mb-1 flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-canvas"
                aria-label="Account menu"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-2xs font-extrabold text-brand-700" aria-hidden>
                  {(user?.name ?? '?').slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-ink">{user?.name}</span>
                  <span className="block truncate text-2xs text-ink-faint">Manage account</span>
                </span>
              </button>
            )}
          >
            {({ close }) => (
              <>
                <MenuItem
                  icon={<Settings className="h-4 w-4" aria-hidden />}
                  onClick={() => {
                    close();
                    navigate('/settings');
                  }}
                >
                  Settings
                </MenuItem>
                <MenuSeparator />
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
        }
      />

      <div className="lg:pl-[248px]">
        <Topbar onOpenMobileNav={() => setMobileOpen(true)} />
        {!online && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 border-b border-amber-100 bg-amber-50 px-4 py-2 text-center text-xs font-bold text-amber-700"
          >
            <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden />
            You&rsquo;re offline — your records cannot sync right now. Changes will fail until the connection returns.
          </div>
        )}
        <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 sm:py-8">
          <Suspense
            fallback={
              <div className="space-y-4">
                <Skeleton className="h-10 w-64" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-48 w-full" />
              </div>
            }
          >
            <div key={location.pathname} className="animate-panel-in">
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export function PageOutlet({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
