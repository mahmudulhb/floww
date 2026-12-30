import { lazy, type LazyExoticComponent, type ComponentType } from 'react';

/**
 * Route-level code splitting with deploy-race recovery.
 *
 * Every page is a lazy chunk, and after a new deployment the chunk file an
 * open tab still references may no longer exist on the CDN — the dynamic
 * import then rejects and the route dies. The standard recovery is ONE full
 * page reload: index.html is re-fetched (it is never cached long), and it
 * points at the new chunk names.
 *
 * The reload is guarded by sessionStorage so a genuinely broken build can
 * never loop the browser. If it already reloaded once (or storage is
 * unavailable), the error is rethrown and surfaces in the route error
 * element instead.
 */

const CHUNK_RELOAD_FLAG = 'floww.chunk-reloaded.v1';

/** The recovery core — exported for its regression test. */
export async function withChunkRecovery<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (err) {
    try {
      if (!window.sessionStorage.getItem(CHUNK_RELOAD_FLAG)) {
        window.sessionStorage.setItem(CHUNK_RELOAD_FLAG, String(Date.now()));
        window.location.reload();
        // Never resolve and never reject: the page is going away, and a
        // rejection here would flash an error screen before the reload.
        return new Promise<never>(() => {});
      }
    } catch {
      // sessionStorage unavailable (private mode, disabled) — fall through
      // and surface the error instead of risking a reload loop.
    }
    throw err;
  }
}

export function lazyPage(
  load: () => Promise<{ default: ComponentType }>,
): LazyExoticComponent<ComponentType> {
  return lazy(() => withChunkRecovery(load));
}
