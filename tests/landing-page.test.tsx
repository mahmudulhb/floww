import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LandingPage } from '@/features/landing/landing-page';
import { AuthPage } from '@/features/auth/auth-page';
import type { SessionUser } from '@/types';
import type { User } from '@supabase/supabase-js';

/**
 * The public landing page at `/`: the first thing a visitor sees, the five
 * modules at a glance, and honest links into the auth flow. Returning users
 * must never see it — they are redirected straight to the app.
 */

const appData = {
  mode: 'supabase' as const,
  client: {},
  ready: false,
  user: null as SessionUser | null,
  supabaseUser: null as User | null,
  loading: false,
  error: null,
  suspension: null,
  demo: false,
  configMissing: false,
  startDemo: vi.fn(),
  resetDemoData: vi.fn(),
  signOut: vi.fn().mockResolvedValue(undefined),
  createWorkspace: vi.fn().mockResolvedValue(undefined),
  refreshWorkspace: vi.fn().mockResolvedValue(undefined),
};

vi.mock('@/app/providers', () => ({
  useAppData: () => appData,
}));

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: vi.fn(() => {
    throw new Error('Not configured in tests.');
  }),
  isSupabaseConfigured: true,
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'test-key',
}));

function renderAt(path: string, routeElement: React.ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={routeElement} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/app" element={<div>APP_HOME</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  appData.user = null;
  appData.supabaseUser = null;
  appData.ready = false;
  appData.loading = false;
  appData.suspension = null;
});

describe('LandingPage (signed out)', () => {
  it('shows the promise, the five modules and the honest-principles card', () => {
    renderAt('/', <LandingPage />);
    expect(screen.getByRole('heading', { level: 1, name: /know what needs your attention/i })).toBeInTheDocument();
    for (const title of ['Cash flow', 'Inventory', 'Pricing', 'Sales', 'Customer care', 'Honest by design']) {
      expect(screen.getByRole('heading', { level: 3, name: title })).toBeInTheDocument();
    }
  });

  it('links the legal pages and every CTA into the auth flow', () => {
    renderAt('/', <LandingPage />);
    const signup = screen.getAllByRole('link', { name: /create your free account|get started/i });
    expect(signup.length).toBeGreaterThanOrEqual(2);
    for (const link of signup) {
      expect(link).toHaveAttribute('href', '/auth?mode=signup');
    }
    // Header carries the sign-in link; the hero's secondary CTA is the demo.
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth');
    expect(screen.getByRole('button', { name: /try the demo/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Demo' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Terms of Use' })).toHaveAttribute('href', '/terms');
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
  });
});

describe('LandingPage (returning users)', () => {
  it('redirects a signed-in user with a workspace straight to the app', () => {
    appData.user = { id: 'u1', email: 'owner@shop.com', name: 'Owner' };
    appData.ready = true;
    renderAt('/', <LandingPage />);
    expect(screen.getByText('APP_HOME')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('sends a signed-in user without a workspace to onboarding (/auth)', () => {
    appData.user = { id: 'u1', email: 'owner@shop.com', name: 'Owner' };
    appData.supabaseUser = { id: 'u1', email: 'owner@shop.com' } as unknown as User;
    appData.ready = false;
    renderAt('/', <LandingPage />);
    expect(screen.getByText(/name your workspace/i)).toBeInTheDocument();
  });
});

describe('AuthPage signup deep link', () => {
  it('opens directly on the create-account form via ?mode=signup', () => {
    renderAt('/auth?mode=signup', <AuthPage />);
    expect(screen.getByRole('heading', { name: /create your account/i })).toBeInTheDocument();
  });

  it('defaults to sign in without the parameter, with a password show/hide toggle', () => {
    renderAt('/auth', <AuthPage />);
    expect(screen.getByRole('heading', { name: /sign in to floww/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /show password/i })).toBeInTheDocument();
  });
});
