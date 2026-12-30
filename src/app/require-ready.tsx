import { type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppData } from './providers';
import { SuspendedScreen } from '@/features/auth/suspended-screen';

/**
 * Guards workspace routes: not signed in → /auth; signed in without a
 * workspace → /auth (the onboarding step names the workspace). A suspended
 * account never reaches either: it sees the suspension notice in place — the
 * database (RLS) has already blocked its data, this is only the honest
 * explanation of that state.
 */
export function RequireReady({ children }: { children: ReactNode }) {
  const { ready, user, suspension } = useAppData();
  if (suspension) {
    return <SuspendedScreen />;
  }
  if (!user || !ready) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}
