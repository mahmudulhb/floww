import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import { AppDataProvider } from '@/app/providers';
import { ROUTES } from '@/app/router';
import { WORKSPACE_STUB } from './helpers/fake-data';

/**
 * Bug 1 regression: "Users often have to enter email and password twice to
 * sign in."
 *
 * The provider resolves the signed-in state asynchronously (onAuthStateChange
 * → resolve()), but auth-page.submit() navigates to /app the moment
 * signInWithPassword resolves — BEFORE that resolution lands. RequireReady
 * then sees supabaseUser === null and bounces back to /auth, where the (now
 * signed-in) user faces an EMPTY sign-in form and types their credentials a
 * second time.
 *
 * The fake Supabase client reproduces the real gotrue-js ordering: the
 * SIGNED_IN notification is awaited inside signInWithPassword BEFORE the
 * promise resolves to the caller. Latencies of the provider's follow-up
 * fetches are controllable so the race is deterministic.
 */

const { sessionState, listener } = vi.hoisted(() => ({
  // Mutable session state shared by the fake auth client and the mocked
  // workspace/suspension fetchers.
  sessionState: {
    user: null as null | { id: string; email: string },
    workspaceId: null as null | 'ws-1',
  },
  listener: { cb: null as null | ((event: string, session: unknown) => void) },
}));

let workspaceDelay = 0;
let suspensionDelay = 0;

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: sessionState.user ? { user: sessionState.user } : null } }),
      // gotrue-js order: save session → await notify(SIGNED_IN) → resolve.
      signInWithPassword: async ({ email }: { email: string }) => {
        sessionState.user = { id: 'u-1', email };
        sessionState.workspaceId = 'ws-1';
        listener.cb?.('SIGNED_IN', { user: sessionState.user });
        await new Promise((r) => setTimeout(r, 0));
        return { data: { user: sessionState.user, session: { user: sessionState.user } }, error: null };
      },
      // Sign-up with an immediate session (email auto-confirm on): the new
      // user has NO workspace yet — the onboarding step must appear.
      signUp: async ({ email }: { email: string }) => {
        sessionState.user = { id: 'u-1', email };
        sessionState.workspaceId = null;
        listener.cb?.('SIGNED_IN', { user: sessionState.user });
        await new Promise((r) => setTimeout(r, 0));
        return { data: { user: sessionState.user, session: { user: sessionState.user } }, error: null };
      },
      signOut: async () => {
        sessionState.user = null;
        sessionState.workspaceId = null;
        listener.cb?.('SIGNED_OUT', null);
      },
      onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
        listener.cb = cb;
        return { data: { subscription: { unsubscribe: () => { if (listener.cb === cb) listener.cb = null; } } } };
      },
    },
  }),
  isSupabaseConfigured: true,
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'test-key',
}));

vi.mock('@/services/supabase/supabaseDataClient', () => ({
  SupabaseDataClient: class {
    constructor() {
      return WORKSPACE_STUB.client;
    }
  },
  fetchMyWorkspaceId: async () => {
    await new Promise((r) => setTimeout(r, workspaceDelay));
    return sessionState.workspaceId;
  },
  fetchMySuspension: async () => {
    await new Promise((r) => setTimeout(r, suspensionDelay));
    return null;
  },
  // Creating a workspace flips the account into the "has workspace" state.
  createWorkspaceWithMembership: async () => {
    sessionState.workspaceId = 'ws-1';
    return 'ws-1';
  },
}));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function mountApp(startPath: string) {
  // A FRESH router per test: the module-level singleton shares location state
  // across tests in this file, which made results order-dependent.
  window.history.replaceState({}, '', startPath);
  const router = createBrowserRouter(ROUTES);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AppDataProvider>
        <RouterProvider router={router} />
      </AppDataProvider>
    </QueryClientProvider>,
  );
  return { ...utils, router };
}

async function signInThroughForm(email = 'owner@shop.com', password = 'correct-horse') {
  await waitFor(() => screen.getByRole('button', { name: /^sign in$/i }));
  const emailInput = await screen.findByLabelText(/email/i);
  const passInput = await screen.findByLabelText(/^password/i);
  fireEvent.change(emailInput, { target: { value: email } });
  fireEvent.change(passInput, { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
}

/** Fill the onboarding workspace name AFTER the sign-in scopeKey remount settles. */
async function fillWorkspaceName(name: string) {
  await screen.findByLabelText(/workspace name/i, {}, { timeout: 3000 });
  // The provider remounts the tree (scopeKey flip) right after the user id
  // first becomes known — let that settle, then use the LIVE input.
  await sleep(60);
  const wsInput = screen.getByLabelText(/workspace name/i) as HTMLInputElement;
  fireEvent.change(wsInput, { target: { value: name } });
  // The remount may still have raced us — verify the value stuck; retry once.
  await sleep(20);
  const current = screen.getByLabelText(/workspace name/i) as HTMLInputElement;
  if (current !== wsInput || current.value === '') {
    fireEvent.change(current, { target: { value: name } });
  }
  return current;
}

beforeEach(() => {
  sessionState.user = null;
  sessionState.workspaceId = null;
  listener.cb = null;
  workspaceDelay = 0;
  suspensionDelay = 0;
});

afterEach(() => {
  vi.clearAllTimers();
});

describe('sign-in race (bug 1)', () => {
  it('reproduces the double-entry: navigation to /app races the provider resolution', async () => {
    // The workspace fetch inside refreshWorkspace is fast (0ms) but the
    // provider's own resolution (fetchMySuspension) is slow (200ms) — normal
    // network jitter. signInWithPassword resolves between the two.
    suspensionDelay = 200;
    const { router } = mountApp('/auth');
    await signInThroughForm();

    // Let every promise settle well past the slow resolution.
    await sleep(400);

    // ---- THE BUG: the (now signed-in) user was bounced back to /auth. ----
    // A signed-in user must never face the sign-in form again — if they do,
    // the form is empty (the page remounts) and they type their credentials
    // a second time.
    const emailInput = screen.queryByLabelText(/email/i) as HTMLInputElement | null;
    const bouncedToAuth =
      router.state.location.pathname === '/auth' &&
      emailInput !== null &&
      emailInput.value === '' &&
      screen.queryByRole('heading', { name: /sign in to floww/i }) !== null;

    expect(bouncedToAuth).toBe(false);
    // And they must have actually reached the workspace shell.
    expect(router.state.location.pathname).toBe('/app');
  }, 15_000);

  it('routes a new signed-up user through workspace onboarding without a dead end', async () => {
    // A brand-new account has NO workspace yet: after sign-up the user must
    // land on the "name your workspace" step, and creating it must take them
    // into the app — never back to an empty sign-in form.
    const { router } = mountApp('/auth?mode=signup');
    await waitFor(() => screen.getByRole('button', { name: /create account/i }));
    fireEvent.change(await screen.findByLabelText(/email/i), { target: { value: 'new@shop.com' } });
    fireEvent.change(await screen.findByLabelText(/^password/i), { target: { value: 'correct-horse' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    // The workspace step appears (session exists, no workspace yet).
    await fillWorkspaceName('Nokshi Craft House');
    fireEvent.click(screen.getByRole('button', { name: /create workspace/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    }, { timeout: 3000 });
  }, 15_000);

  it('keeps the user signed in when an older auth resolution finishes after a newer one', async () => {
    // Scenario: a TOKEN_REFRESHED resolution is slow; meanwhile the session is
    // signed out (e.g. another tab / token failure) and that newer, faster
    // resolution completes first. The stale one must not resurrect the user.
    const { router } = mountApp('/auth');
    suspensionDelay = 0;
    await signInThroughForm();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
    await waitFor(() => {
      // The sidebar (app shell fully rendered) is visible.
      expect(screen.getByRole('link', { name: /cash flow/i })).toBeInTheDocument();
    }, { timeout: 3000 });

    // Now: a slow refresh resolution starts …
    workspaceDelay = 250;
    suspensionDelay = 250;
    act(() => {
      listener.cb?.('TOKEN_REFRESHED', null);
    });
    // … the user is signed out before it completes; the SIGNED_OUT
    // resolution is the newer one and resolves immediately.
    await act(async () => {
      sessionState.user = null;
      sessionState.workspaceId = null;
      listener.cb?.('SIGNED_OUT', null);
      await sleep(10);
    });

    // The stale resolution is still in flight here — wait past it.
    await sleep(400);

    // ---- THE BUG: the stale resolution resurrects the signed-out user. ----
    // The client has NO session anymore, so visiting / must show the public
    // landing page, not bounce to /app (ghost sign-in).
    act(() => {
      void router.navigate('/');
    });
    await sleep(150);
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByRole('heading', { level: 1, name: /know what needs your attention/i })).toBeInTheDocument();
  }, 15_000);
});
