import { type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useIsAdmin } from '@/hooks/useAdmin';

/**
 * Guards the /admin route. While the admin flag is being checked we render
 * nothing (the shell already shows a skeleton for the surrounding layout);
 * a confirmed non-admin is sent back to the workspace. The Edge Functions
 * re-verify admin access server-side, so this UI gate is cosmetic only.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAdmin, isLoading } = useIsAdmin();
  if (isLoading) return null;
  if (!isAdmin) return <Navigate to="/app" replace />;
  return <>{children}</>;
}
