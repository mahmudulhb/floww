/**
 * Admin panel pure logic: summaries, filtering and suspension guards for the
 * user-account list. The data itself comes from the admin-users Edge Function
 * (service-role, admin-verified); everything here is derived on the client.
 *
 * The server re-checks every rule below — these helpers exist so the UI can
 * explain *before* the request why an account cannot be suspended.
 */

export interface AdminWorkspaceSummary {
  id: string;
  name: string;
  role: string;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  isAdmin: boolean;
  /** true while a suspension row exists (RLS already blocks this account). */
  suspended: boolean;
  suspensionReason: string | null;
  suspendedAt: string | null;
  workspaces: AdminWorkspaceSummary[];
}

export interface AdminUserStats {
  total: number;
  withWorkspace: number;
  /** Accounts created in the last 7 days (by ISO date, not exact hours). */
  newThisWeek: number;
  /** Accounts whose last sign-in was within the last 7 days. */
  activeThisWeek: number;
  neverSignedIn: number;
  suspended: number;
}

export const MAX_SUSPENSION_REASON_LENGTH = 500;

function withinDays(iso: string | null, now: Date, days: number): boolean {
  if (!iso) return false;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return false;
  return now.getTime() - then <= days * 24 * 60 * 60 * 1000;
}

export function summarizeAdminUsers(users: readonly AdminUserRecord[], now = new Date()): AdminUserStats {
  let withWorkspace = 0;
  let newThisWeek = 0;
  let activeThisWeek = 0;
  let neverSignedIn = 0;
  let suspended = 0;
  for (const u of users) {
    if (u.workspaces.length > 0) withWorkspace += 1;
    if (withinDays(u.createdAt, now, 7)) newThisWeek += 1;
    if (withinDays(u.lastSignInAt, now, 7)) activeThisWeek += 1;
    if (!u.lastSignInAt) neverSignedIn += 1;
    if (u.suspended) suspended += 1;
  }
  return { total: users.length, withWorkspace, newThisWeek, activeThisWeek, neverSignedIn, suspended };
}

/** Case-insensitive filter across email, workspace names and user id. */
export function filterAdminUsers(users: readonly AdminUserRecord[], query: string): AdminUserRecord[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...users];
  return users.filter(
    (u) =>
      u.email.toLowerCase().includes(q) ||
      u.id.toLowerCase().includes(q) ||
      u.workspaces.some((w) => w.name.toLowerCase().includes(q)),
  );
}

/**
 * Validate the required suspension reason. The reason is stored in the
 * suspension row and the admin audit log — it must exist and be honest.
 * Returns the error message, or null when the reason is acceptable.
 */
export function validateSuspensionReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length === 0) {
    return 'A reason is required — it is recorded in the audit log.';
  }
  if (trimmed.length > MAX_SUSPENSION_REASON_LENGTH) {
    return `The reason must be ${MAX_SUSPENSION_REASON_LENGTH} characters or fewer.`;
  }
  return null;
}

/**
 * Why can this account NOT be suspended right now? Returns the explanation,
 * or null when suspension is allowed. Mirrors the Edge Function's server-side
 * checks: never self, never an admin, never twice.
 */
export function suspensionBlockedReason(user: AdminUserRecord, callerAdminId: string | null): string | null {
  if (callerAdminId !== null && user.id === callerAdminId) {
    return 'You cannot suspend your own admin account.';
  }
  if (user.isAdmin) {
    return 'Admin accounts cannot be suspended.';
  }
  if (user.suspended) {
    return 'This account is already suspended.';
  }
  return null;
}
