import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ResetPasswordPage } from '@/features/auth/reset-password-page';

/**
 * The set-new-password page behind the reset email link:
 *  - with a valid recovery session → the new-password form (min length +
 *    match validation, then updateUser + sign-out),
 *  - without one → an honest "link is no longer valid" state,
 *  - suspended accounts are refused.
 */

const updateUser = vi.fn().mockResolvedValue({ data: {}, error: null });

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    auth: {
      updateUser,
    },
  }),
  isSupabaseConfigured: true,
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'test-key',
}));

const { signOutMock, useAppDataMock } = vi.hoisted(() => ({
  signOutMock: vi.fn().mockResolvedValue(undefined),
  useAppDataMock: vi.fn(),
}));

vi.mock('@/app/providers', () => ({
  useAppData: () => useAppDataMock(),
}));

function mockState(partial: {
  supabaseUser: { id: string; email: string } | null;
  loading?: boolean;
  suspension?: { reason: string; suspendedAt: string } | null;
}) {
  useAppDataMock.mockReturnValue({
    supabaseUser: partial.supabaseUser,
    loading: partial.loading ?? false,
    suspension: partial.suspension ?? null,
    signOut: signOutMock,
  });
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
}

function type(password: string, confirm: string) {
  const newPass = screen.getByLabelText(/^New password/);
  const confirmPass = screen.getByLabelText(/^Repeat the new password/);
  const setValInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setValInput?.call(newPass, password);
  newPass.dispatchEvent(new Event('input', { bubbles: true }));
  setValInput?.call(confirmPass, confirm);
  confirmPass.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  updateUser.mockClear();
  signOutMock.mockClear();
});

describe('ResetPasswordPage', () => {
  it('shows the new-password form when a recovery session exists', () => {
    mockState({ supabaseUser: { id: 'u-1', email: 'owner@shop.com' } });
    renderPage();
    expect(screen.getByText('Set a new password')).toBeInTheDocument();
    expect(screen.getByLabelText(/^New password/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /update password/i })).toBeInTheDocument();
  });

  it('rejects a too-short password before touching the server', async () => {
    mockState({ supabaseUser: { id: 'u-1', email: 'owner@shop.com' } });
    renderPage();
    type('abc', 'abc');
    screen.getByRole('button', { name: /update password/i }).click();
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/at least 6 characters/i);
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('rejects mismatched confirmation', async () => {
    mockState({ supabaseUser: { id: 'u-1', email: 'owner@shop.com' } });
    renderPage();
    type('correct-horse', 'correct-horse-battery');
    screen.getByRole('button', { name: /update password/i }).click();
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/do not match/i);
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('updates the password and ends the recovery session', async () => {
    mockState({ supabaseUser: { id: 'u-1', email: 'owner@shop.com' } });
    renderPage();
    type('new-password-1', 'new-password-1');
    screen.getByRole('button', { name: /update password/i }).click();
    await waitFor(() => {
      expect(updateUser).toHaveBeenCalledWith({ password: 'new-password-1' });
      expect(signOutMock).toHaveBeenCalled();
    });
  });

  it('reports an expired or invalid link honestly when there is no session', () => {
    mockState({ supabaseUser: null });
    renderPage();
    expect(screen.getByText(/this reset link is no longer valid/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /back to sign in/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/^New password/)).not.toBeInTheDocument();
  });

  it('refuses password changes for a suspended account', () => {
    mockState({ supabaseUser: { id: 'u-1', email: 'owner@shop.com' }, suspension: { reason: 'Fraud', suspendedAt: 'now' } });
    renderPage();
    expect(screen.getByText(/your account is suspended/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^New password/)).not.toBeInTheDocument();
  });
});
