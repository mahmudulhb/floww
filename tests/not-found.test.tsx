import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotFoundPage } from '@/features/not-found/not-found-page';

/**
 * The custom 404: unknown URLs must show a branded page with a way back —
 * for signed-in AND signed-out visitors (it lives outside the auth guard).
 */
describe('NotFoundPage', () => {
  it('renders the 404 message with a way back to the app', () => {
    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByText(/this page doesn’t exist/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /back to floww/i })).toBeInTheDocument();
    expect(document.title).toBe('Page not found · Floww');
  });
});
