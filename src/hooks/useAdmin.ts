import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getSupabaseClient } from '@/lib/supabase/client';
import type { AdminUserRecord } from '@/lib/calculations/admin';
import { useAppData } from '@/app/providers';

/**
 * Admin access + data hooks.
 *
 * `useIsAdmin` reads the caller's own row from public.admins (RLS allows
 * self-select only), so the UI can show /admin without talking to any
 * privileged endpoint.
 *
 * `useAdminUsers` / `useSuspendUser` / `useUnsuspendUser` call the
 * admin-users Edge Function, which verifies the admin flag server-side with
 * the service-role key before doing anything. Suspend/unsuspend actions are
 * executed and audited entirely server-side — this client only sends the
 * request and refreshes the list.
 */

export function useIsAdmin() {
  const { supabaseUser } = useAppData();
  const query = useQuery({
    queryKey: ['admin', 'status', supabaseUser?.id ?? null],
    queryFn: async (): Promise<boolean> => {
      if (!supabaseUser) return false;
      const sb = getSupabaseClient();
      const { data, error } = await sb
        .from('admins')
        .select('user_id')
        .eq('user_id', supabaseUser.id)
        .maybeSingle();
      // A missing table (42P01, or PostgREST's PGRST205 schema-cache miss)
      // simply means migration 0005 has not been run on this deployment —
      // nobody is admin, which is not an error the user needs to see.
      if (error) {
        const code = (error as { code?: string }).code;
        if (code === '42P01' || code === 'PGRST205') return false;
        throw error;
      }
      return Boolean(data);
    },
    enabled: Boolean(supabaseUser),
    staleTime: 5 * 60_000,
    retry: false,
  });

  return {
    isAdmin: query.data ?? false,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}

/**
 * functions.invoke returns FunctionsHttpError for non-2xx responses with the
 * raw `Response` on `error.context` — the body (e.g. the server's
 * `{ "error": "…" }` message) must be read with `await context.json()`.
 */
async function functionsErrorMessage(error: unknown): Promise<string> {
  const res = (error as { context?: Response }).context;
  if (res) {
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) return body.error;
    } catch {
      // response not JSON — fall through to the generic message
    }
  }
  return error instanceof Error ? error.message : 'Unknown error';
}

export function useAdminUsers() {
  return useQuery({
    queryKey: ['admin', 'users'],
    queryFn: async (): Promise<AdminUserRecord[]> => {
      const sb = getSupabaseClient();
      // The admin-users function only accepts GET for listing. functions.invoke
      // defaults to POST, which the function answers with 405 — so the method
      // must be passed explicitly.
      const { data, error } = await sb.functions.invoke<{ users: AdminUserRecord[] }>('admin-users', {
        method: 'GET',
      });
      if (error) {
        throw new Error(await functionsErrorMessage(error));
      }
      return data?.users ?? [];
    },
    staleTime: 60_000,
    retry: false,
  });
}

/** POST body shared by both moderation actions. */
interface SuspendArgs {
  userId: string;
  reason: string;
}

async function invokeAdminAction(action: 'suspend' | 'unsuspend', args: SuspendArgs): Promise<void> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.functions.invoke<{ ok: boolean }>('admin-users', {
    body: { action, userId: args.userId, reason: args.reason },
  });
  if (error) {
    throw new Error(await functionsErrorMessage(error));
  }
  if (!data?.ok) throw new Error('The server did not confirm the action.');
}

export function useSuspendUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: SuspendArgs) => invokeAdminAction('suspend', args),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      toast.success('Account suspended.', {
        description: 'Sign-in and data access are blocked. The action is recorded in the audit log.',
      });
    },
    onError: (err: unknown) =>
      toast.error(err instanceof Error ? err.message : 'Could not suspend the account.'),
  });
}

export function useUnsuspendUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: SuspendArgs) => invokeAdminAction('unsuspend', args),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      toast.success('Account unsuspended.', {
        description: 'The user can sign in and use their workspace again.',
      });
    },
    onError: (err: unknown) =>
      toast.error(err instanceof Error ? err.message : 'Could not unsuspend the account.'),
  });
}
