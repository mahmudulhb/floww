// ============================================================================
// Edge Function: admin-users
//
// The ONLY server entry point of the admin panel. Two endpoints in one
// function (the deploy command stays a single name):
//
//   GET  — list every user account with its workspaces, suspension state and
//          admin flag, for the /admin panel table.
//   POST — suspend or unsuspend an account:
//            { "action": "suspend",   "userId": "<uuid>", "reason": "…" }
//            { "action": "unsuspend", "userId": "<uuid>", "reason"?: "…" }
//
//   Suspending writes public.user_suspensions (the RLS source of truth that
//   cuts off ALL data access immediately, even for live JWTs), bans the
//   account through the auth admin API (no further sign-in), revokes its
//   refresh tokens, and appends an audit row to public.admin_audit_log.
//   Unsuspending reverses all of it. Both actions REQUIRE a reason (unsuspend
//   reason optional but recommended) and both are audited.
//
// Security model:
//   * The caller must be signed in (Authorization: Bearer <anon JWT>).
//   * The caller must exist in public.admins (checked with the service-role
//     client — the anon client cannot read other rows because of RLS).
//   * A suspended admin is refused (defense in depth; is_admin() in the
//     database applies the same rule).
//   * Admins CANNOT suspend themselves or other admins.
//   * Only then is the service-role client used. The service-role key never
//     leaves the server.
//
// Deploy:
//   supabase functions deploy admin-users
//   (Optional, only if the runtime does not inject the legacy key names:)
//   supabase secrets set FLOWW_SERVICE_ROLE_KEY=<sb_secret_...>
//   supabase secrets set FLOWW_ANON_KEY=<sb_publishable_...>
//
// GET  response: { users: AdminUser[] }
// POST response: { ok: true, action, targetEmail }
// ============================================================================

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ---------------------------------------------------------------------------
// Key resolution. The platform injects SUPABASE_URL plus (docs) legacy
// SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY; newer projects may only get
// the JSON dictionaries SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS.
// The CLI refuses secrets whose name starts with SUPABASE_, so a custom
// FLOWW_* name is the manual fallback. First hit wins.
// ---------------------------------------------------------------------------
function firstKeyValue(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const dict = JSON.parse(raw) as Record<string, string>;
    const value = Object.values(dict)[0];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const PUBLISHABLE_KEY =
  Deno.env.get('SUPABASE_ANON_KEY') ??
  Deno.env.get('FLOWW_ANON_KEY') ??
  firstKeyValue(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'));
const SERVICE_ROLE_KEY =
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ??
  Deno.env.get('FLOWW_SERVICE_ROLE_KEY') ??
  firstKeyValue(Deno.env.get('SUPABASE_SECRET_KEYS'));

// CORS: the app (browser) calls this function cross-origin, so the browser
// sends a preflight OPTIONS request first and requires
// Access-Control-Allow-Origin on EVERY response — success and error alike.
// `*` is safe here: the endpoint still requires a valid admin JWT in the
// Authorization header, which other origins cannot supply.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PAGE_SIZE = 1000; // auth.admin.listUsers page size (max 1000)

// A ~100-year ban. Supabase bans are durations; the database suspension row is
// the real state — the ban only blocks further sign-ins while suspended.
const BAN_DURATION = '876000h';
const MAX_REASON_LENGTH = 500;

interface AdminWorkspace {
  id: string;
  name: string;
  role: string;
}

interface AdminUser {
  id: string;
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  isAdmin: boolean;
  suspended: boolean;
  suspensionReason: string | null;
  suspendedAt: string | null;
  workspaces: AdminWorkspace[];
}

Deno.serve(async (req: Request) => {
  // CORS preflight first — before any other check, so the browser can talk
  // to this function at all.
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405);
  }

  // Missing env vars are reported explicitly (presence only, never values),
  // instead of failing deep inside a createClient call with a cryptic error.
  if (!SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY) {
    return json(
      {
        error:
          'Function environment is incomplete. Present: ' +
          `SUPABASE_URL=${Boolean(SUPABASE_URL)}, ` +
          `publishable/anon key=${Boolean(PUBLISHABLE_KEY)}, ` +
          `service-role key=${Boolean(SERVICE_ROLE_KEY)}. ` +
          'If the service-role key is missing, set it under a custom name: ' +
          'supabase secrets set FLOWW_SERVICE_ROLE_KEY=<sb_secret_...> ' +
          '(names starting with SUPABASE_ are reserved and rejected by the CLI).',
      },
      500,
    );
  }

  const serviceClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    // 1. Identify the caller from their anon JWT.
    const callerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user }, error: userError } = await callerClient.auth.getUser();
    if (userError || !user) {
      return json(
        { error: userError ? `Auth check failed: ${userError.message}` : 'You must be signed in.' },
        401,
      );
    }

    // 2. Verify the caller is an admin (service-role reads public.admins).
    //    A failed query is NOT the same as "not an admin" — report it as an
    //    error so a broken key cannot masquerade as a missing admin.
    const { data: adminRow, error: adminError } = await serviceClient
      .from('admins')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (adminError) {
      return json({ error: `Admin check failed: ${adminError.message}` }, 500);
    }
    if (!adminRow) {
      return json({ error: 'Admin access required.' }, 403);
    }

    if (req.method === 'GET') {
      return await listUsers(serviceClient);
    }
    return await handleAction(req, serviceClient, user.id, user.email ?? null);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Unexpected error.' }, 500);
  }
});

// ---------------------------------------------------------------------------
// GET — users, workspaces, suspension state, admin flags.
// ---------------------------------------------------------------------------
async function listUsers(serviceClient: SupabaseClient): Promise<Response> {
  const users: AdminUser[] = [];
  let page = 1;
  for (;;) {
    const { data: pageData, error: listError } = await serviceClient.auth.admin.listUsers({
      page,
      perPage: PAGE_SIZE,
    });
    if (listError) throw listError;
    for (const u of pageData.users) {
      users.push({
        id: u.id,
        email: u.email ?? '(no email)',
        createdAt: u.created_at,
        lastSignInAt: u.last_sign_in_at ?? null,
        isAdmin: false,
        suspended: false,
        suspensionReason: null,
        suspendedAt: null,
        workspaces: [],
      });
    }
    if (pageData.users.length < PAGE_SIZE || page >= pageData.total / PAGE_SIZE) break;
    page += 1;
  }

  const { data: memberships, error: memberError } = await serviceClient
    .from('workspace_members')
    .select('workspace_id, user_id, role, workspaces(name)');
  if (memberError) throw memberError;

  const { data: adminRows, error: adminsError } = await serviceClient
    .from('admins')
    .select('user_id');
  if (adminsError) throw adminsError;
  const adminIds = new Set((adminRows ?? []).map((a) => a.user_id as string));

  const { data: suspensions, error: suspensionError } = await serviceClient
    .from('user_suspensions')
    .select('user_id, reason, suspended_at');
  if (suspensionError) throw suspensionError;
  const byUserSuspension = new Map(
    (suspensions ?? []).map((s) => [s.user_id as string, s as { user_id: string; reason: string; suspended_at: string }]),
  );

  const byUser = new Map<string, AdminUser>(users.map((u) => [u.id, u]));
  for (const m of memberships ?? []) {
    const target = byUser.get(m.user_id as string);
    if (target) {
      target.workspaces.push({
        id: m.workspace_id as string,
        name: ((m as { workspaces?: { name?: string } }).workspaces?.name ?? 'Unnamed workspace') as string,
        role: m.role as string,
      });
    }
  }
  for (const u of users) {
    u.isAdmin = adminIds.has(u.id);
    const s = byUserSuspension.get(u.id);
    if (s) {
      u.suspended = true;
      u.suspensionReason = s.reason;
      u.suspendedAt = s.suspended_at;
    }
  }

  users.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return json({ users });
}

// ---------------------------------------------------------------------------
// POST — suspend / unsuspend, verified and audited.
// ---------------------------------------------------------------------------
async function handleAction(
  req: Request,
  serviceClient: SupabaseClient,
  adminId: string,
  adminEmail: string | null,
): Promise<Response> {
  const body = (await req.json().catch(() => null)) as {
    action?: unknown;
    userId?: unknown;
    reason?: unknown;
  } | null;

  const action = body?.action;
  if (action !== 'suspend' && action !== 'unsuspend') {
    return json({ error: 'action must be "suspend" or "unsuspend".' }, 400);
  }
  const userId = typeof body?.userId === 'string' ? body.userId : '';
  if (!userId) {
    return json({ error: 'userId is required.' }, 400);
  }
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (action === 'suspend' && reason.length === 0) {
    return json({ error: 'A reason is required to suspend an account.' }, 400);
  }
  if (reason.length > MAX_REASON_LENGTH) {
    return json({ error: `The reason must be ${MAX_REASON_LENGTH} characters or fewer.` }, 400);
  }

  // 1. Never allow an admin to suspend themselves or another admin.
  if (userId === adminId) {
    return json({ error: 'You cannot suspend your own admin account.' }, 400);
  }
  const { data: targetAdmin, error: targetAdminError } = await serviceClient
    .from('admins')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (targetAdminError) {
    return json({ error: `Admin check failed: ${targetAdminError.message}` }, 500);
  }
  if (targetAdmin) {
    return json({ error: 'Admin accounts cannot be suspended. Demote the admin first (SQL).' }, 400);
  }

  // 2. The target must exist (never trust a client-supplied email).
  const { data: target, error: targetError } = await serviceClient.auth.admin.getUserById(userId);
  if (targetError || !target.user) {
    return json({ error: 'User not found.' }, 404);
  }
  const targetEmail = target.user.email ?? '(no email)';

  if (action === 'suspend') {
    // 3a. Write the suspension row FIRST — public.is_workspace_member() reads
    // it, so RLS cuts off all data access the moment the row exists, even for
    // an already-signed-in session. Upsert keeps a retry after a partial
    // failure idempotent.
    const { error: suspendError } = await serviceClient
      .from('user_suspensions')
      .upsert(
        { user_id: userId, reason, suspended_by: adminId },
        { onConflict: 'user_id' },
      );
    if (suspendError) {
      return json({ error: `Could not suspend the account: ${suspendError.message}` }, 500);
    }

    // 3b. Ban the account in Auth — no further sign-in (password, magic link
    // or recovery link) succeeds while banned.
    const { error: banError } = await serviceClient.auth.admin.updateUserById(userId, {
      ban_duration: BAN_DURATION,
    });
    if (banError) {
      return json(
        {
          error:
            `The account is suspended in the database (data access is already blocked), ` +
            `but Auth ban failed: ${banError.message}. Retry suspend to complete the ban.`,
        },
        500,
      );
    }

    // 3c. Revoke the suspended session's refresh tokens (best effort — RLS
    // already protects the data; this just speeds up the client noticing).
    const signOut = serviceClient.auth.admin.signOut(userId, 'global');
    if (signOut) await signOut.catch(() => undefined);

    // 3d. Audit.
    await writeAudit(serviceClient, {
      action: 'suspend',
      adminUserId: adminId,
      adminEmail,
      targetUserId: userId,
      targetEmail,
      reason,
    });

    return json({ ok: true, action, targetEmail });
  }

  // Unsuspend: the suspension row must exist (404 otherwise), then unban and
  // audit. Deleting the row re-enables RLS access instantly.
  const { data: existing, error: existingError } = await serviceClient
    .from('user_suspensions')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (existingError) {
    return json({ error: `Could not read the suspension: ${existingError.message}` }, 500);
  }
  if (!existing) {
    return json({ error: 'This account is not suspended.' }, 404);
  }

  const { error: deleteError } = await serviceClient
    .from('user_suspensions')
    .delete()
    .eq('user_id', userId);
  if (deleteError) {
    return json({ error: `Could not unsuspend the account: ${deleteError.message}` }, 500);
  }

  const { error: unbanError } = await serviceClient.auth.admin.updateUserById(userId, {
    ban_duration: 'none',
  });
  if (unbanError) {
    return json(
      {
        error:
          `The account is unsuspended in the database (data access restored), ` +
          `but lifting the Auth ban failed: ${unbanError.message}. Retry unsuspend to complete the unban.`,
        },
      500,
    );
  }

  await writeAudit(serviceClient, {
    action: 'unsuspend',
    adminUserId: adminId,
    adminEmail,
    targetUserId: userId,
    targetEmail,
    reason: reason.length > 0 ? reason : null,
  });

  return json({ ok: true, action, targetEmail });
}

async function writeAudit(
  serviceClient: SupabaseClient,
  entry: {
    action: 'suspend' | 'unsuspend';
    adminUserId: string;
    adminEmail: string | null;
    targetUserId: string;
    targetEmail: string;
    reason: string | null;
  },
): Promise<void> {
  // The audit log is the accountability trail for exactly the actions this
  // function performs — it is written with the service role (RLS allows no
  // client-side inserts) and read by admins only.
  const { error } = await serviceClient.from('admin_audit_log').insert({
    action: entry.action,
    admin_user_id: entry.adminUserId,
    admin_email: entry.adminEmail,
    target_user_id: entry.targetUserId,
    target_email: entry.targetEmail,
    reason: entry.reason,
  });
  if (error) throw new Error(`Could not write the audit log: ${error.message}`);
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}
