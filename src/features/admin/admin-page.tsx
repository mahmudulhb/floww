import { useMemo, useState } from 'react';
import { Search, ShieldCheck, ShieldOff, UserRound, Users } from 'lucide-react';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useAdminUsers, useSuspendUser, useUnsuspendUser } from '@/hooks/useAdmin';
import {
  filterAdminUsers,
  summarizeAdminUsers,
  suspensionBlockedReason,
  validateSuspensionReason,
  type AdminUserRecord,
} from '@/lib/calculations/admin';
import { formatDateTime } from '@/lib/date';
import { useAppData } from '@/app/providers';
import { Card, CardBody, CardHeader, Chip, EmptyState, PageHeader, QueryErrorState, Skeleton, TableWrap } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/inputs';
import { Dialog } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

/**
 * Admin panel — view every user account and stop illegal use.
 *
 * The panel can suspend an account with a required reason (and reverse it).
 * Every action is performed and audited by the admin-users Edge Function,
 * which re-verifies admin access server-side — this UI alone grants nothing,
 * and admins can never suspend themselves or other admins (enforced on both
 * sides).
 */
export function AdminPage() {
  usePageTitle('Admin');
  const { supabaseUser } = useAppData();
  const { data: users, isLoading, isError, error, refetch } = useAdminUsers();
  const suspend = useSuspendUser();
  const unsuspend = useUnsuspendUser();
  const [query, setQuery] = useState('');
  const [suspendTarget, setSuspendTarget] = useState<AdminUserRecord | null>(null);
  const [unsuspendTarget, setUnsuspendTarget] = useState<AdminUserRecord | null>(null);

  const stats = useMemo(() => (users ? summarizeAdminUsers(users) : null), [users]);
  const filtered = useMemo(() => (users ? filterAdminUsers(users, query) : []), [users, query]);
  const callerAdminId = supabaseUser?.id ?? null;

  return (
    <>
      <PageHeader
        title="Admin"
        actions={<Chip tone="violet" dot>Admin only</Chip>}
      />

      {/* Summary cards */}
      {stats && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <AdminStat icon={<Users className="h-4 w-4" aria-hidden />} label="Accounts" value={stats.total} />
          <AdminStat icon={<ShieldCheck className="h-4 w-4" aria-hidden />} label="With workspace" value={stats.withWorkspace} />
          <AdminStat icon={<UserRound className="h-4 w-4" aria-hidden />} label="New (7 days)" value={stats.newThisWeek} />
          <AdminStat icon={<UserRound className="h-4 w-4" aria-hidden />} label="Active (7 days)" value={stats.activeThisWeek} />
          <AdminStat icon={<UserRound className="h-4 w-4" aria-hidden />} label="Never signed in" value={stats.neverSignedIn} />
          <AdminStat icon={<ShieldOff className="h-4 w-4" aria-hidden />} label="Suspended" value={stats.suspended} />
        </div>
      )}

      {/* User table */}
      <Card>
        <CardHeader
          title="User accounts"
          subtitle={`${filtered.length}${filtered.length !== (users?.length ?? 0) ? ` of ${users?.length ?? 0}` : ''} account${filtered.length === 1 ? '' : 's'}`}
          actions={
            <div className="relative w-full max-w-xs sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden />
              <Input
                className="pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search email or workspace…"
                aria-label="Search user accounts"
              />
            </div>
          }
        />
        <CardBody className="p-0">
          {isError ? (
            <div className="p-5">
              <QueryErrorState
                title="Could not load user accounts"
                error={error instanceof Error ? error : undefined}
                onRetry={() => void refetch()}
              />
              <p className="mt-3 text-center text-xs text-ink-faint">
                If this is a fresh deployment, deploy the admin Edge Function first:{' '}
                <code className="rounded bg-canvas px-1 py-0.5">supabase functions deploy admin-users</code>
              </p>
            </div>
          ) : isLoading ? (
            <div className="space-y-2 p-5">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" aria-hidden />}
              title={query ? 'No accounts match this search' : 'No user accounts yet'}
              description={query ? 'Try a different email or workspace name.' : 'Accounts appear here as soon as people sign up.'}
            />
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <th className="floww-th">Account</th>
                  <th className="floww-th">Workspace</th>
                  <th className="floww-th">Signed up</th>
                  <th className="floww-th">Last sign-in</th>
                  <th className="floww-th text-right">Status</th>
                  <th className="floww-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const blockedReason = suspensionBlockedReason(u, callerAdminId);
                  return (
                    <tr key={u.id} className="floww-table-row">
                      <td className="floww-td">
                        <span className="block max-w-[220px] truncate font-bold text-ink" title={u.email}>{u.email}</span>
                        <span className="block text-2xs text-ink-faint">{u.id.slice(0, 8)}…</span>
                      </td>
                      <td className="floww-td">
                        {u.workspaces.length === 0 ? (
                          <span className="text-ink-faint">—</span>
                        ) : (
                          <span className="flex max-w-[200px] flex-col gap-0.5">
                            {u.workspaces.map((w) => (
                              <span key={w.id} className="truncate font-semibold text-ink" title={w.name}>
                                {w.name}
                                <span className="ml-1.5 text-2xs font-medium text-ink-faint">{w.role}</span>
                              </span>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className="floww-td whitespace-nowrap text-ink-soft">{formatDateTime(u.createdAt)}</td>
                      <td className="floww-td whitespace-nowrap">
                        {u.lastSignInAt ? (
                          <span className="text-ink-soft">{formatDateTime(u.lastSignInAt)}</span>
                        ) : (
                          <Chip tone="gray">Never</Chip>
                        )}
                      </td>
                      <td className="floww-td text-right">
                        {u.suspended ? (
                          <Chip tone="red" dot>
                            <span title={u.suspensionReason ?? 'Suspended'}>Suspended</span>
                          </Chip>
                        ) : u.isAdmin ? (
                          <Chip tone="violet">Admin</Chip>
                        ) : (
                          <Chip tone="green">Active</Chip>
                        )}
                      </td>
                      <td className="floww-td text-right">
                        {u.suspended ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setUnsuspendTarget(u)}
                            aria-label={`Unsuspend ${u.email}`}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Unsuspend
                          </Button>
                        ) : (
                          <span title={blockedReason ?? undefined}>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-danger-600 hover:bg-danger-50"
                              disabled={blockedReason !== null}
                              onClick={() => setSuspendTarget(u)}
                              aria-label={`Suspend ${u.email}`}
                            >
                              <ShieldOff className="h-3.5 w-3.5" aria-hidden /> Suspend
                            </Button>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
          )}
        </CardBody>
      </Card>

      {/* Suspension requires a reason that lands in the audit log. */}
      <SuspendDialog
        target={suspendTarget}
        loading={suspend.isPending}
        onClose={() => setSuspendTarget(null)}
        onConfirm={async (reason) => {
          if (!suspendTarget) return;
          await suspend.mutateAsync({ userId: suspendTarget.id, reason });
          setSuspendTarget(null);
        }}
      />

      {/* Unsuspend confirmation — explicit about what is restored. */}
      <ConfirmDialog
        open={unsuspendTarget !== null}
        onClose={() => setUnsuspendTarget(null)}
        title={`Unsuspend ${unsuspendTarget?.email ?? ''}?`}
        message="The account can sign in and use its workspace again immediately. The reversal is recorded in the audit log."
        confirmLabel="Unsuspend account"
        destructive={false}
        loading={unsuspend.isPending}
        onConfirm={async () => {
          if (!unsuspendTarget) return;
          await unsuspend.mutateAsync({ userId: unsuspendTarget.id, reason: '' });
          setUnsuspendTarget(null);
        }}
      />
    </>
  );
}

/**
 * Suspend dialog with a REQUIRED reason (validated live, enforced again by
 * the Edge Function). Confirms exactly what the user loses.
 */
function SuspendDialog({
  target,
  loading,
  onClose,
  onConfirm,
}: {
  target: AdminUserRecord | null;
  loading: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setReason('');
    setError(null);
    setBusy(false);
  };

  const confirm = async () => {
    const problem = validateSuspensionReason(reason);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await onConfirm(reason.trim());
      reset();
    } catch {
      // toast shown by the mutation's onError
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={target !== null}
      onClose={() => {
        reset();
        onClose();
      }}
      title={`Suspend ${target?.email ?? ''}?`}
      description="The account loses sign-in and all data access immediately. The reason is required and stored in the audit log."
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              reset();
              onClose();
            }}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void confirm()} loading={busy || loading}>
            Suspend account
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="text-sm leading-6 text-ink-soft">
          Use this to stop illegal or abusive use. The user sees that their account is suspended and
          why — nothing else in their workspace is read or changed.
        </p>
        <Field
          label="Reason"
          required
          htmlFor="suspend-reason"
          error={error ?? undefined}
          hint="Example: “Repeated fraudulent invoices — reported by customer.”"
        >
          <Textarea
            id="suspend-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Why is this account being suspended?"
            aria-label="Suspension reason"
            autoFocus
          />
        </Field>
      </div>
    </Dialog>
  );
}

function AdminStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="floww-card flex items-center gap-3 px-4 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-lg font-extrabold leading-tight text-ink">{value}</p>
        <p className="truncate text-2xs font-bold uppercase tracking-wide text-ink-faint">{label}</p>
      </div>
    </div>
  );
}
