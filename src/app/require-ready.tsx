import { type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppData } from './providers';
import { SuspendedScreen } from '@/features/auth/suspended-screen';
import { RouteSplash } from '@/components/app/route-splash';

/**
 * Guards workspace routes: not signed in → /auth; signed in without a
 * workspace → /auth (the onboarding step names the workspace). A suspended
 * account never reaches either: it sees the suspension notice in place — the
 * database (RLS) has already blocked its data, this is only the honest
 * explanation of that state.
 *
 * While the auth state is being RESOLVED and the user is not yet known, this
 * guard WAITS (splash) instead of redirecting. signInWithPassword resolves to
 * the caller before the provider's onAuthStateChange → resolve() chain has
 * fetched the user, so a blind redirect here used to bounce a just-signed-in
 * user back to /auth with an empty form — the "enter your password twice" bug.
 */
export function RequireReady({ children }: { children: ReactNode }) {
  const { ready, user, suspension, loading, error } = useAppData();
  if (suspension) {
    return <SuspendedScreen />;
  }
  if (!user) {
    // Auth resolution in flight: wait, do not bounce to /auth.
    if (loading) {
      return <RouteSplash label="Checking your session…" />;
    }
    // Supabase unreachable (or the session check failed): an explicit,
    // retryable error screen — never a redirect that pretends the user is
    // signed out.
    if (error) {
      return <ConnectionFailedScreen error={error} />;
    }
    return <Navigate to="/auth" replace />;
  }
  if (!ready) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}

/** Full-screen, retryable failure state for an unreachable backend. */
function ConnectionFailedScreen({ error }: { error: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-6" role="alert">
      <div className="w-full max-w-md rounded-xl border border-danger-100 bg-surface p-6 text-center shadow-soft">
        <p className="text-sm font-bold text-danger-600">Could not reach your workspace</p>
        <p className="mt-1 break-words text-sm text-ink-soft">{error} — check your connection and try again.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-brand-600"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
