import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminPage } from '@/features/admin/admin-page';
import type { AdminUserRecord } from '@/lib/calculations/admin';

/**
 * The admin panel UI against a mocked backend: summary numbers, the account
 * table, search, and the suspend/unsuspend flow with its required reason.
 * Impersonation ("Sign in as") was REMOVED — a test asserts it stays gone.
 * Data access itself is enforced by the database and the Edge Function
 * (verified against real PostgreSQL), not by this UI.
 */

const suspendMutate = vi.fn().mockResolvedValue(undefined);
const unsuspendMutate = vi.fn().mockResolvedValue(undefined);

vi.mock('@/app/providers', () => ({
  useAppData: () => ({
    supabaseUser: { id: 'me-the-admin' },
    suspension: null,
    signOut: vi.fn(),
  }),
}));

vi.mock('@/hooks/useAdmin', () => ({
  useIsAdmin: () => ({ isAdmin: true, isLoading: false, isError: false }),
  useAdminUsers: () => ({
    data: MOCK_USERS,
    isLoading: false,
    isError: false,
    error: null,
    refetch: () => Promise.resolve(),
  }),
  useSuspendUser: () => ({ mutateAsync: suspendMutate, isPending: false }),
  useUnsuspendUser: () => ({ mutateAsync: unsuspendMutate, isPending: false }),
}));

const MOCK_USERS: AdminUserRecord[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'owner@shop.com',
    createdAt: '2026-12-01T10:00:00.000Z',
    lastSignInAt: '2026-12-29T10:00:00.000Z',
    isAdmin: false,
    suspended: false,
    suspensionReason: null,
    suspendedAt: null,
    workspaces: [{ id: 'w-1', name: 'Nokshi Craft House', role: 'owner' }],
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'ghost@shop.com',
    createdAt: '2026-12-20T10:00:00.000Z',
    lastSignInAt: null,
    isAdmin: false,
    suspended: true,
    suspensionReason: 'Repeated fraudulent invoices.',
    suspendedAt: '2026-12-28T09:00:00.000Z',
    workspaces: [],
  },
  {
    id: 'me-the-admin',
    email: 'chief@shop.com',
    createdAt: '2026-11-01T10:00:00.000Z',
    lastSignInAt: '2026-12-30T08:00:00.000Z',
    isAdmin: true,
    suspended: false,
    suspensionReason: null,
    suspendedAt: null,
    workspaces: [{ id: 'w-2', name: 'HQ', role: 'owner' }],
  },
];

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AdminPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function setInput(value: string, element: HTMLElement) {
  const input = element as HTMLInputElement;
  const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setVal?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('AdminPage', () => {
  it('shows the summary counts derived from the user list, including suspended', () => {
    renderPage();
    expect(screen.getByText('Accounts')).toBeInTheDocument();
    // "Suspended" appears as the stat label AND ghost's status chip.
    expect(screen.getAllByText('Suspended').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Never signed in')).toBeInTheDocument();
  });

  it('lists every account with email, workspace, sign-in state and status chip', () => {
    renderPage();
    expect(screen.getByText('owner@shop.com')).toBeInTheDocument();
    expect(screen.getByText('ghost@shop.com')).toBeInTheDocument();
    expect(screen.getByText('Nokshi Craft House')).toBeInTheDocument();
    expect(screen.getByText('Never')).toBeInTheDocument();
    // "Suspended": the stat label + ghost's status chip; "Admin": page title + chief's chip
    expect(screen.getAllByText('Suspended').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Admin').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTitle('Repeated fraudulent invoices.')).toBeInTheDocument();
  });

  it('offers no impersonation — "Sign in as" stays removed', () => {
    renderPage();
    expect(screen.queryByText(/sign in as/i)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/impersonat/i);
  });

  it('disables Suspend for admins and self, with the reason in the tooltip', () => {
    renderPage();
    const suspendAdmin = screen.getByRole('button', { name: /suspend chief@shop\.com/i });
    expect(suspendAdmin).toBeDisabled();
    const wrapperTitle = suspendAdmin.parentElement?.getAttribute('title') ?? '';
    // chief@shop.com IS the mocked caller — the self-suspension rule fires first.
    expect(wrapperTitle).toMatch(/cannot suspend your own admin account/i);
  });

  it('offers Unsuspend for suspended accounts', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /unsuspend ghost@shop\.com/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /suspend owner@shop\.com/i })).toBeEnabled();
  });

  it('opens the suspend dialog and refuses to submit without a reason', async () => {
    renderPage();
    screen.getByRole('button', { name: /suspend owner@shop\.com/i }).click();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/suspend owner@shop\.com/i);

    screen.getByRole('button', { name: /suspend account/i }).click();
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/reason is required/i);
    });
    expect(suspendMutate).not.toHaveBeenCalled();
  });

  it('suspends with the trimmed reason and closes the dialog', async () => {
    renderPage();
    screen.getByRole('button', { name: /suspend owner@shop\.com/i }).click();
    await screen.findByRole('dialog');

    const reason = screen.getByLabelText('Suspension reason');
    const setVal = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    setVal?.call(reason, 'Illegal use — reported by a customer.  ');
    reason.dispatchEvent(new Event('input', { bubbles: true }));

    screen.getByRole('button', { name: /suspend account/i }).click();
    await waitFor(() => {
      expect(suspendMutate).toHaveBeenCalledWith({ userId: '11111111-1111-1111-1111-111111111111', reason: 'Illegal use — reported by a customer.' });
    });
  });

  it('confirms unsuspension before calling the server', async () => {
    renderPage();
    screen.getByRole('button', { name: /unsuspend ghost@shop\.com/i }).click();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/unsuspend ghost@shop\.com/i);
    screen.getByRole('button', { name: /unsuspend account/i }).click();
    await waitFor(() => {
      expect(unsuspendMutate).toHaveBeenCalledWith({ userId: '22222222-2222-2222-2222-222222222222', reason: '' });
    });
  });

  it('filters the table by search query', async () => {
    renderPage();
    const search = screen.getByLabelText('Search user accounts');
    search.focus();
    setInput('ghost', search);
    await waitFor(() => {
      expect(screen.queryByText('owner@shop.com')).not.toBeInTheDocument();
      expect(screen.getByText('ghost@shop.com')).toBeInTheDocument();
    });
  });
});
