import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import { lazyPage, withChunkRecovery } from '@/app/lazy-page';
import { RouteErrorScreen } from '@/components/app/route-error';

/**
 * Bug 2 mitigation (lazy chunks after a deployment):
 *  - a failed chunk import triggers exactly ONE safe full reload (guarded by
 *    sessionStorage) so the fresh index.html can point at the new chunk names;
 *  - a second failure (broken build, or the reload already spent) surfaces as
 *    a rejected import → the branded route error screen, never a loop;
 *  - a successful import never reloads.
 * Also covered: a route render error shows the branded errorElement instead
 * of React Router's raw default error dump.
 */

const FLAG = 'floww.chunk-reloaded.v1';
const originalLocation = window.location;
let reloadMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.sessionStorage.clear();
  reloadMock = vi.fn();
  Object.defineProperty(window, 'location', {
    value: { ...originalLocation, reload: reloadMock },
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  Object.defineProperty(window, 'location', { value: originalLocation, writable: true, configurable: true });
});

describe('lazyPage deploy-race recovery', () => {
  it('reloads exactly once when the chunk import fails', async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      throw new Error('Loading chunk 42 failed. (NetworkError)');
    };
    // First failure: reload triggered, flag set, promise parked (never
    // settles — the page is about to be replaced by the reload).
    let settled = false;
    const parked = withChunkRecovery(loader).then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(settled).toBe(false);
    expect(reloadMock).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(FLAG)).not.toBeNull();
    expect(calls).toBe(1);
    void parked;
  });

  it('does not reload again once the guard flag is set — the error surfaces instead', async () => {
    window.sessionStorage.setItem(FLAG, String(Date.now()));
    const loader = async () => {
      throw new Error('Loading chunk 42 failed. (NetworkError)');
    };
    await expect(withChunkRecovery(loader)).rejects.toThrow('Loading chunk 42 failed');
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('never reloads when the import succeeds', async () => {
    const loader = async () => ({ ok: true });
    await expect(withChunkRecovery(loader)).resolves.toEqual({ ok: true });
    expect(reloadMock).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(FLAG)).toBeNull();
  });
});

describe('RouteErrorScreen (router errorElement)', () => {
  it('shows a branded, retryable screen for a route that throws', async () => {
    function Throwing(): never {
      throw new Error('boom while rendering');
    }
    const router = createBrowserRouter([
      {
        errorElement: <RouteErrorScreen />,
        children: [{ path: '/', element: <Throwing /> }],
      },
    ]);
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { name: /this page could not load/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reload floww/i })).toBeInTheDocument();
    expect(screen.getByText(/boom while rendering/i)).toBeInTheDocument();
  });

  it('is reached when a lazy chunk fails after its one safe reload was spent', async () => {
    window.sessionStorage.setItem(FLAG, String(Date.now()));
    const Page = lazyPage(async () => {
      throw new Error('Loading chunk 99 failed.');
    });
    const router = createBrowserRouter([
      {
        errorElement: <RouteErrorScreen />,
        children: [{ path: '/', element: <Page /> }],
      },
    ]);
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { name: /this page could not load/i })).toBeInTheDocument();
    expect(reloadMock).not.toHaveBeenCalled();
    expect(screen.getByText(/Loading chunk 99 failed/i)).toBeInTheDocument();
  });

  it('triggers the one safe reload when a lazy chunk fails for the first time', async () => {
    const Page = lazyPage(async () => {
      throw new Error('Loading chunk 7 failed.');
    });
    const router = createBrowserRouter([{ path: '/', element: <Page /> }]);
    render(<RouterProvider router={router} />);
    await waitFor(() => {
      expect(reloadMock).toHaveBeenCalledTimes(1);
    });
  });
});
