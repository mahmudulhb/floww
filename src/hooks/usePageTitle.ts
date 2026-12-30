import { useEffect } from 'react';

/**
 * Keeps the browser tab title in sync with the open page — "Cash Flow · Floww".
 * Restores the base title on unmount so leaving a page never leaves a stale title.
 */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · Floww`;
    return () => {
      document.title = 'Floww — Grow in a Flow';
    };
  }, [title]);
}
