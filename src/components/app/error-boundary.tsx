import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FlowwLogo } from '@/components/layout/logo';

/**
 * App-wide render error boundary. Without it a single crashing component takes
 * the whole tree down to a blank white page — the worst possible production
 * failure mode. The fallback explains what happened and offers a clean reload;
 * the raw error is kept under a <details> for support/reporting.
 */

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Surface in the console with the component stack — silent failures make
    // production issues undebuggable.
    console.error('Floww crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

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
          <h1 className="mt-4 text-xl font-extrabold text-ink">Something went wrong</h1>
          <p className="mt-2 text-sm text-ink-soft">
            An unexpected error stopped this page. Your records are safe — reloading almost always fixes it.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Button onClick={() => window.location.reload()}>
              <RotateCcw className="h-4 w-4" aria-hidden /> Reload Floww
            </Button>
          </div>
          {this.state.error.message && (
            <details className="mt-6 text-left">
              <summary className="cursor-pointer text-xs font-bold text-ink-faint">Technical details</summary>
              <pre className="mt-2 overflow-x-auto rounded-lg border border-line bg-surface px-3 py-2 text-2xs text-ink-soft">
                {this.state.error.message}
              </pre>
            </details>
          )}
        </div>
      </div>
    );
  }
}
