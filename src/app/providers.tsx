import { Fragment, createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DataClient, SessionUser } from '@/types';
import { SupabaseDataClient, fetchMyWorkspaceId, fetchMySuspension, createWorkspaceWithMembership } from '@/services/supabase/supabaseDataClient';
import { getSupabaseClient } from '@/lib/supabase/client';
import { resetDoneStore, resetSnoozeStore } from '@/hooks/useAttention';
import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * App-wide data context: Supabase auth + workspace membership + persistence
 * behind RLS. The provider only mounts when Supabase is configured (App.tsx
 * gates on the env vars and renders the setup screen otherwise), so there is
 * no demo fallback anywhere in the product.
 */

export type DataMode = 'supabase';

/** The signed-in user's own suspension row (owner-readable via RLS), if any. */
export interface AccountSuspension {
  reason: string;
  suspendedAt: string;
}

interface AppData {
  mode: DataMode;
  client: DataClient;
  /** true once the user is signed in AND has a workspace */
  ready: boolean;
  user: SessionUser | null;
  supabaseUser: User | null;
  loading: boolean;
  error: string | null;
  /** Non-null when the signed-in account is suspended — every surface must show the suspension notice. */
  suspension: AccountSuspension | null;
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

  // Cached records belong to one account. WHEN the signed-in user changes
  // (sign-in, sign-out, account switch) the whole cache is dropped and the page tree is
  // remounted (see `scopeKey` below), so a shared browser can never show one
  // workspace's data to another account. Nothing happens on the first mount —
  // clearing the cache while the first queries are still subscribing would leave
  // them waiting forever.
  const signedInUserId = supabaseUser?.id ?? null;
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
      workspaceId && signedInUserId
        ? new SupabaseDataClient(workspaceId, signedInEmail)
        : NO_WORKSPACE_CLIENT,
    [workspaceId, signedInUserId, signedInEmail],
  );

  const user: SessionUser | null = useMemo(() => {
    if (!supabaseUser) return null;
    return { id: supabaseUser.id, email: supabaseUser.email ?? '', name: supabaseUser.email?.split('@')[0] ?? null };
  }, [supabaseUser]);

  const value = useMemo<AppData>(() => ({
    mode: 'supabase',
    client,
    ready: Boolean(supabaseUser && workspaceId),
    user,
    supabaseUser,
    loading,
    error,
    suspension,
    signOut: async () => {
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
      setWorkspaceId(await fetchMyWorkspaceId());
    },
  }), [client, user, supabaseUser, loading, error, suspension, workspaceId]);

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
