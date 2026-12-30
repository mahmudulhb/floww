import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DataClient, SessionUser } from '@/types';
import { SupabaseDataClient, fetchMyWorkspaceId, fetchMySuspension, createWorkspaceWithMembership } from '@/services/supabase/supabaseDataClient';
import { DemoDataClient } from '@/services/demo/demoClient';
import { buildDemoSeed } from '@/services/demo/seed';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { resetDoneStore, resetSnoozeStore } from '@/hooks/useAttention';
import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * App-wide data context: Supabase auth + workspace membership + persistence
 * behind RLS — plus an explicit, clearly-labelled DEMO mode.
 *
 * Demo mode exists for one audience: judges/reviewers who need to explore the
 * product without creating an account. It is a purely client-side workspace
 * (the DemoDataClient seeded with sample data, persisted to localStorage) —
 * it never authenticates, never touches Supabase and never sees or writes a
 * single real row. Every surface in demo mode shows a DEMO badge; signing out
 * of it returns to the normal signed-out state.
 */

export type DataMode = 'supabase' | 'demo';

/** sessionStorage flag keeping a demo session across reloads (per tab). */
const DEMO_SESSION_KEY = 'floww.demo.session.v1';

const DEMO_USER: SessionUser = { id: 'demo-owner', email: 'demo@floww.app', name: 'Demo' };

/** The signed-in user's own suspension row (owner-readable via RLS), if any. */
export interface AccountSuspension {
  reason: string;
  suspendedAt: string;
}

interface AppData {
  mode: DataMode;
  client: DataClient;
  /** true once the user is signed in AND has a workspace (always true in demo mode) */
  ready: boolean;
  user: SessionUser | null;
  supabaseUser: User | null;
  loading: boolean;
  error: string | null;
  /** Non-null when the signed-in account is suspended — every surface must show the suspension notice. */
  suspension: AccountSuspension | null;
  /** True while exploring the client-side demo workspace (no account, no backend). */
  demo: boolean;
  /** True when Supabase env vars are missing — real sign-in is impossible, demo still works. */
  configMissing: boolean;
  /** Enter the demo workspace (no account needed — judges/reviewers). */
  startDemo: () => void;
  /** Restore the seeded demo data (discards demo edits). */
  resetDemoData: () => void;
  signOut: () => Promise<void>;
  createWorkspace: (name: string) => Promise<void>;
  refreshWorkspace: () => Promise<void>;
}

const AppDataContext = createContext<AppData | null>(null);

/**
 * Stand-in for the data client while nobody is signed in. Pages only render
 * behind RequireReady (signed in + workspace), so it is never legitimately
 * used — but if a call ever slipped through, it fails loudly instead of
 * silently reading someone else's data.
 */
const NO_WORKSPACE_CLIENT: DataClient = new Proxy({} as DataClient, {
  get: () => {
    throw new Error('No signed-in workspace available.');
  },
});

export function AppDataProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const [supabaseUser, setSupabaseUser] = useState<User | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [suspension, setSuspension] = useState<AccountSuspension | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Demo mode: a client-side workspace for judges/reviewers. Persisted in
  // sessionStorage (per tab, survives reloads, ends with the tab).
  const [demo, setDemo] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(DEMO_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [demoClient, setDemoClient] = useState<DemoDataClient | null>(() => (demo ? new DemoDataClient() : null));
  const startDemo = useCallback(() => {
    try {
      window.sessionStorage.setItem(DEMO_SESSION_KEY, '1');
    } catch {
      // storage unavailable — demo still works for this page lifetime
    }
    setDemoClient((c) => c ?? new DemoDataClient());
    setDemo(true);
  }, []);
  const exitDemo = useCallback(() => {
    try {
      window.sessionStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      // ignore
    }
    setDemo(false);
  }, []);
  const resetDemoData = useCallback(() => {
    if (!demo) return;
    queryClient.clear();
    setDemoClient(new DemoDataClient(buildDemoSeed()));
  }, [demo, queryClient]);

  // Cached records belong to one account. WHEN the signed-in user changes
  // (sign-in, sign-out, account switch, entering/leaving demo) the whole cache
  // is dropped and the page tree is remounted (see `scopeKey` below), so a
  // shared browser can never show one workspace's data to another account —
  // and demo data can never mix with a real account's. Nothing happens on the
  // first mount — clearing the cache while the first queries are still
  // subscribing would leave them waiting forever.
  const signedInUserId = demo ? DEMO_USER.id : (supabaseUser?.id ?? null);
  const previousUserIdRef = useRef<string | null>(signedInUserId);
  const [scopeKey, setScopeKey] = useState<string | null>(signedInUserId);
  useEffect(() => {
    if (previousUserIdRef.current === signedInUserId) return;
    previousUserIdRef.current = signedInUserId;
    queryClient.clear();
    if (signedInUserId === null) {
      window.localStorage.removeItem('floww.search.recent.v1');
      resetSnoozeStore();
      resetDoneStore();
    }
    setScopeKey(signedInUserId);
  }, [queryClient, signedInUserId]);

  useEffect(() => {
    // Without Supabase env vars real auth is impossible — but the demo
    // workspace still works (it never talks to a server). The auth surfaces
    // show the honest "backend not configured" screen with a demo entry.
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    const sb: SupabaseClient = getSupabaseClient();
    let cancelled = false;
    // Sequence guard: auth events (INITIAL_SESSION, SIGNED_IN, SIGNED_OUT,
    // TOKEN_REFRESHED, …) can overlap when the network is slow, and two
    // resolve() calls may then finish OUT OF ORDER. A stale one must never be
    // allowed to overwrite the results of a newer one (it would resurrect a
    // signed-out user as a ghost session, or hide a just-signed-in one).
    let latestResolveSeq = 0;

    const resolve = async () => {
      const seq = ++latestResolveSeq;
      setLoading(true);
      setError(null);
      try {
        const { data } = await sb.auth.getSession();
        const user = data.session?.user ?? null;
        // Suspension is checked with the session: the owner-readable row is the
        // client-side mirror of the RLS state the database enforces anyway.
        const [wsId, accountSuspension] = user
          ? await Promise.all([fetchMyWorkspaceId(), fetchMySuspension()])
          : [null, null];
        if (cancelled || seq !== latestResolveSeq) return;
        setSupabaseUser(user);
        setWorkspaceId(wsId);
        setSuspension(accountSuspension);
      } catch (err) {
        if (!cancelled && seq === latestResolveSeq) {
          setError(err instanceof Error ? err.message : 'Failed to reach Supabase.');
        }
      } finally {
        if (!cancelled && seq === latestResolveSeq) setLoading(false);
      }
    };

    // NOTE: no supabase-js call is ever awaited inside the callback itself —
    // gotrue-js awaits listener callbacks, and a blocking call there can
    // deadlock on the client's internal locks. Fire-and-forget is safe.
    void resolve();
    const { data: authListener } = sb.auth.onAuthStateChange(() => {
      void resolve();
    });
    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // The data client is rebuilt only when the ACCOUNT or WORKSPACE changes —
  // not on every auth event (getSession returns a fresh User object each
  // time), so token refreshes do not churn the query layer.
  const signedInEmail = supabaseUser?.email ?? 'Owner';
  const client = useMemo<DataClient>(
    () =>
      demo
        ? (demoClient ?? new DemoDataClient())
        : workspaceId && signedInUserId
          ? new SupabaseDataClient(workspaceId, signedInEmail)
          : NO_WORKSPACE_CLIENT,
    [demo, demoClient, workspaceId, signedInUserId, signedInEmail],
  );

  const user: SessionUser | null = useMemo(() => {
    if (demo) return DEMO_USER;
    if (!supabaseUser) return null;
    return { id: supabaseUser.id, email: supabaseUser.email ?? '', name: supabaseUser.email?.split('@')[0] ?? null };
  }, [demo, supabaseUser]);

  const value = useMemo<AppData>(() => ({
    mode: demo ? 'demo' : 'supabase',
    client,
    ready: demo ? true : Boolean(supabaseUser && workspaceId),
    user,
    // In demo mode there is no Supabase user by definition — exposing a real
    // one here would let demo surfaces (e.g. the admin check) leak account state.
    supabaseUser: demo ? null : supabaseUser,
    loading: demo ? false : loading,
    error: demo ? null : error,
    suspension: demo ? null : suspension,
    demo,
    configMissing: !isSupabaseConfigured,
    startDemo,
    resetDemoData,
    signOut: async () => {
      if (demo) {
        exitDemo();
        return;
      }
      if (!isSupabaseConfigured) return;
      await getSupabaseClient().auth.signOut();
      setSupabaseUser(null);
      setWorkspaceId(null);
      setSuspension(null);
    },
    createWorkspace: async (name: string) => {
      const id = await createWorkspaceWithMembership(name);
      setWorkspaceId(id);
      setLoading(false);
    },
    refreshWorkspace: async () => {
      if (demo) return;
      setWorkspaceId(await fetchMyWorkspaceId());
    },
  }), [client, user, supabaseUser, loading, error, suspension, workspaceId, demo, demoClient, startDemo, exitDemo, resetDemoData]);

  // key={scopeKey}: a different account gets a fresh component tree with fresh queries.
  return (
    <AppDataContext.Provider value={value}>
      <Fragment key={scopeKey ?? 'signed-out'}>{children}</Fragment>
    </AppDataContext.Provider>
  );
}

// Context hook and provider intentionally live in one file (the standard React
// context pattern); the fast-refresh limitation is accepted here.
// eslint-disable-next-line react-refresh/only-export-components
export function useAppData(): AppData {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider.');
  return ctx;
}
