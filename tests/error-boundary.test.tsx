import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from '@/components/app/error-boundary';
import { usePageTitle } from '@/hooks/usePageTitle';

/**
 * Production safety net: a crashing component must never take the app to a
 * blank page — the boundary renders a recoverable fallback instead.
 */

function Boom(): never {
  throw new Error('kaboom: broken render');
}

describe('ErrorBoundary', () => {
  it('renders children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>All good</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('All good')).toBeInTheDocument();
  });

  it('shows the recovery fallback when a child crashes', () => {
    // Silence React's expected error logging for this test.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reload floww/i })).toBeInTheDocument();
    expect(screen.getByText('Technical details')).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe('usePageTitle', () => {
  it('sets the document title and restores it on unmount', () => {
    function Page() {
      usePageTitle('Cash Flow');
      return <p>page</p>;
    }
    const { unmount } = render(<Page />);
    expect(document.title).toBe('Cash Flow · Floww');
    unmount();
    expect(document.title).toBe('Floww — Grow in a Flow');
  });
});
