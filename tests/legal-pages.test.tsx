import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthPage } from '@/features/auth/auth-page';
import { PrivacyPage, TermsPage } from '@/features/legal/legal-pages';
import { REPORT_EMAIL } from '@/lib/config';

/**
 * The public legal pages: reachable from the sign-up screen, honest about
 * prohibited use, administrator visibility, suspension policy and the report
 * address (a clearly-marked placeholder until launch).
 */

vi.mock('@/app/providers', () => ({
  useAppData: () => ({
    supabaseUser: null,
    loading: false,
    ready: false,
    suspension: null,
    error: null,
    signOut: vi.fn().mockResolvedValue(undefined),
    createWorkspace: vi.fn().mockResolvedValue(undefined),
    refreshWorkspace: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: vi.fn(() => {
    throw new Error('Not configured in tests.');
  }),
  isSupabaseConfigured: true,
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'test-key',
}));

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('TermsPage', () => {
  it('states prohibited use, admin visibility, suspension and a report email', () => {
    renderWithRouter(<TermsPage />);
    expect(screen.getByText('Terms of Use')).toBeInTheDocument();
    expect(screen.getByText('3. Prohibited use')).toBeInTheDocument();
    expect(screen.getByText('illegal activity', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('4. What administrators can see')).toBeInTheDocument();
    expect(screen.getByText(/impersonation is not a feature/i)).toBeInTheDocument();
    expect(screen.getByText('5. Account suspension')).toBeInTheDocument();
    expect(screen.getByText(/every suspension requires a recorded reason/i)).toBeInTheDocument();
    expect(screen.getByText('6. Reporting problems')).toBeInTheDocument();
    const reports = screen.getAllByText(REPORT_EMAIL);
    expect(reports.length).toBeGreaterThanOrEqual(2); // suspension appeal + reporting section
    for (const report of reports) {
      expect(report.closest('a')).toHaveAttribute('href', expect.stringContaining('mailto:'));
    }
  });

  it('never claims an admin can browse the user’s business records', () => {
    renderWithRouter(<TermsPage />);
    expect(screen.getByText(/administrators do not browse, read or export your business records/i)).toBeInTheDocument();
  });
});

describe('PrivacyPage', () => {
  it('covers collected data, admin visibility, suspension handling and deletion', () => {
    renderWithRouter(<PrivacyPage />);
    expect(screen.getByText('Privacy Policy')).toBeInTheDocument();
    expect(screen.getByText('1. What we collect')).toBeInTheDocument();
    expect(screen.getByText(/passwords are never stored in plain text/i)).toBeInTheDocument();
    expect(screen.getByText('5. Suspended accounts')).toBeInTheDocument();
    expect(screen.getByText('6. Deleting your data')).toBeInTheDocument();
    expect(screen.getAllByText(/row level security/i).length).toBeGreaterThanOrEqual(1);
  });
});

describe('Sign-up screen legal links', () => {
  it('links the Terms of Use and Privacy Policy before an account is created', async () => {
    renderWithRouter(<AuthPage />);
    // Switch to sign-up mode — the legal note appears before the user commits.
    screen.getByRole('button', { name: /create an account/i }).click();
    await screen.findByText(/by creating an account you agree/i);
    for (const [name, href] of [['Terms of Use', '/terms'], ['Privacy Policy', '/privacy']] as const) {
      const links = screen.getAllByRole('link', { name });
      expect(links.length).toBeGreaterThanOrEqual(2); // consent note + footer
      for (const link of links) expect(link).toHaveAttribute('href', href);
    }
  });

  it('keeps the legal links reachable from the signed-out layout footer', () => {
    renderWithRouter(<AuthPage />);
    expect(screen.getAllByRole('link', { name: 'Terms of Use' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Privacy Policy' }).length).toBeGreaterThanOrEqual(1);
  });

  it('offers a password-reset entry point on the sign-in card', () => {
    renderWithRouter(<AuthPage />);
    expect(screen.getByRole('button', { name: 'Reset it' })).toBeInTheDocument();
  });
});
