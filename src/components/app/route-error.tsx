import { useRouteError } from 'react-router-dom';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { FlowwLogo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';

/**
 * Router-level error element. Without one, React Router answers any error
 * thrown while rendering a route with its raw default error page (a grey
 * stack dump) — indistinguishable from a broken site. Every route error is
 * instead met with the same calm explanation the render error boundary uses,
 * plus a one-click reload. Used as the root `errorElement` in the router, so
 * it also covers lazy chunks that fail to load after a deploy (the lazyPage
 * wrapper rethrows those once its safe reload has been spent).
 */
export function RouteErrorScreen() {
  const error = useRouteError();
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : 'An unexpected error occurred.';

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md text-center">
        <div className="mb-6 flex justify-center">
          <FlowwLogo />
        </div>
        <div className="flex justify-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-danger-50 text-danger-500" aria-hidden>
            <AlertTriangle className="h-6 w-6" />
          </span>
        </div>
        <h1 className="mt-4 text-xl font-extrabold text-ink">This page could not load</h1>
        <p className="mt-2 text-sm text-ink-soft">
          An error stopped this screen from rendering. Your records are safe — reloading usually fixes it (a new version
          of Floww may have just been published).
        </p>
        <div className="mt-6 flex justify-center">
          <Button onClick={() => window.location.reload()}>
            <RotateCcw className="h-4 w-4" aria-hidden /> Reload Floww
          </Button>
        </div>
        {message && (
          <details className="mt-6 text-left">
            <summary className="cursor-pointer text-xs font-bold text-ink-faint">Technical details</summary>
            <pre className="mt-2 overflow-x-auto rounded-lg border border-line bg-surface px-3 py-2 text-2xs text-ink-soft">
              {message}
            </pre>
          </details>
        )}
      </div>
    </div>
  );
}
