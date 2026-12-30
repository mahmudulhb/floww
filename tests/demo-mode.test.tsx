import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import { AppDataProvider } from '@/app/providers';
import { ROUTES } from '@/app/router';

/**
 * Demo mode — the judges/reviewers way in: one click on "Try the demo" opens
 * the client-side sample workspace with NO account and NO backend.
 *
 * These tests run with Supabase deliberately UNCONFIGURED, proving demo mode
 * is fully independent of the backend:
 *  - the landing page renders and its demo button enters the app;
 *  - the demo workspace (Nokshi Craft House seed) is visible, with the
 *    honest DEMO badge in the sidebar;
 *  - signing out leaves the demo and returns to the signed-out surface
 *    (which, unconfigured, is the "needs a backend" screen with its own
 *    demo entry).
 */

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => {
    throw new Error('Supabase is not configured.');
  },
  isSupabaseConfigured: false,
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
}));

// The Supabase data client module must never be constructed in demo mode;
// its import is harmless (no side effects at module scope).
vi.mock('@/services/supabase/supabaseDataClient', () => ({
  SupabaseDataClient: class {
    constructor() {
      throw new Error('SupabaseDataClient must not be constructed in demo mode.');
    }
  },
  fetchMyWorkspaceId: vi.fn(async () => null),
  fetchMySuspension: vi.fn(async () => null),
  createWorkspaceWithMembership: vi.fn(async () => {
    throw new Error('Not available in demo mode.');
  }),
}));

function mountApp(startPath: string) {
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

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.removeItem('floww.demo.workspace.v1');
});

describe('demo mode', () => {
  it('enters the demo workspace from the landing page without any backend', async () => {
    const { router } = mountApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: /know what needs your attention/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /try the demo/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    }, { timeout: 5000 });

    // The seeded demo workspace is loaded and the honest DEMO badge shows.
    expect((await screen.findAllByText('Nokshi Craft House', {}, { timeout: 5000 })).length).toBeGreaterThan(0);
    expect(screen.getByText('DEMO')).toBeInTheDocument();
  }, 20_000);

  it('leaves the demo via sign out and returns to the signed-out surface', async () => {
    const { router } = mountApp('/');
    fireEvent.click(await screen.findByRole('button', { name: /try the demo/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    }, { timeout: 5000 });
    expect((await screen.findAllByText('Nokshi Craft House', {}, { timeout: 5000 })).length).toBeGreaterThan(0);

    // Sign out through the sidebar account menu.
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /sign out/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/auth');
    }, { timeout: 5000 });
    // Unconfigured backend: the honest setup screen with a demo entry.
    expect(await screen.findByText(/Floww needs a backend/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try the demo/i })).toBeInTheDocument();
  }, 20_000);

  it('re-enters the demo from the unconfigured auth screen', async () => {
    const { router } = mountApp('/auth');
    expect(await screen.findByText(/Floww needs a backend/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /try the demo/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    }, { timeout: 5000 });
    expect((await screen.findAllByText('Nokshi Craft House', {}, { timeout: 5000 })).length).toBeGreaterThan(0);
  }, 20_000);

  it('keeps a demo session across a fresh provider mount (sessionStorage)', async () => {
    // First mount enters the demo…
    const first = mountApp('/');
    fireEvent.click(await first.findByRole('button', { name: /try the demo/i }));
    await first.findAllByText('Nokshi Craft House', {}, { timeout: 5000 });
    first.unmount();

    // …a remount (e.g. reload) restores it without clicking again.
    const second = mountApp('/app');
    await waitFor(() => {
      expect(second.router.state.location.pathname).toBe('/app');
    }, { timeout: 5000 });
    expect((await screen.findAllByText('Nokshi Craft House', {}, { timeout: 5000 })).length).toBeGreaterThan(0);
    expect(screen.getByText('DEMO')).toBeInTheDocument();
  }, 20_000);

  it('never exposes a Supabase user while in demo mode', async () => {
    const { router } = mountApp('/');
    fireEvent.click(await screen.findByRole('button', { name: /try the demo/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    }, { timeout: 5000 });
    // The admin entry (which reads the Supabase user) must not appear.
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /cash flow/i })).toBeInTheDocument();
    });
    expect(screen.queryByText('User accounts')).not.toBeInTheDocument();
  }, 20_000);
});
