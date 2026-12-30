-- ============================================================================
-- Floww — migration 0006: account suspension, admin audit log, data integrity
--
-- Three concerns, all enforced in the DATABASE (never only in the UI):
--
-- 1. ACCOUNT SUSPENSION (admin panel — stop illegal use)
--    * public.user_suspensions — one row per suspended user (row present =
--      suspended) with the required reason, who suspended them and when.
--    * A suspended user CANNOT sign in: the admin Edge Function additionally
--      bans the account through the auth admin API when it writes this table.
--    * A suspended user who is already signed in loses ALL data access
--      IMMEDIATELY — the RLS helper public.is_workspace_member() now returns
--      false for suspended users, so every business-table policy (0001/0002)
--      denies reads and writes, including through existing JWTs.
--    * public.create_workspace() refuses suspended users.
--    * Suspended users cannot re-attach to a workspace: membership rows are
--      hidden from them (members_self_select), so the app resolves "no
--      workspace" and shows the suspension screen instead of onboarding.
--    * The suspension row itself is readable by its owner (so the app can
--      show an honest "your account is suspended, reason: …" screen) and by
--      nobody else. Writes happen exclusively through the service role —
--      there is deliberately NO insert/update/delete policy.
--
-- 2. ADMIN AUDIT LOG
--    * public.admin_audit_log records WHO (admin), DID WHAT (action), TO WHOM
--      (target user), WHY (reason) and WHEN. Written ONLY by the Edge
--      Function (service role, which bypasses RLS) — no insert policy exists.
--    * Readable ONLY by admins (public.is_admin()).
--
-- 3. DATA INTEGRITY
--    * Payments on an invoice can NEVER exceed the invoice total — enforced
--      by deferred constraint triggers that also fire when an invoice is
--      later edited DOWN below its recorded payments. A row lock on the
--      invoice serialises concurrent payment writes, so two racing requests
--      cannot both slip under the cap.
--    * invoice_id, lead_id, product_id and customer_id must belong to the
--      SAME workspace as the row that references them — a BEFORE trigger per
--      referencing table. (Triggers rather than composite FKs so the existing
--      ON DELETE RESTRICT / SET NULL semantics of 0001 are preserved.)
--
-- Safe to run on a database with existing data:
--   * all changes are ADDITIVE (no column is dropped or retyped);
--   * if existing data already violates the payment cap, the migration lists
--     the problem and ABORTS instead of silently installing a broken guard.
--
-- Order: run after 0001–0005. Idempotent (safe to re-run).
-- ============================================================================


-- ============================================================================
-- 1. Account suspension
-- ============================================================================

create table if not exists public.user_suspensions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  suspended_by uuid references auth.users(id) on delete set null,
  suspended_at timestamptz not null default now()
);

create index if not exists idx_user_suspensions_by
  on public.user_suspensions(suspended_by);

alter table public.user_suspensions enable row level security;

-- Owner-only read: the app shows the suspended user their own status and the
-- reason. There is no policy for anon, and none for insert/update/delete —
-- suspension state changes ONLY through the service role (Edge Function).
drop policy if exists suspensions_self_select on public.user_suspensions;
create policy suspensions_self_select on public.user_suspensions
  for select using (user_id = auth.uid());

-- Internal helper: is a given user (default: the caller) suspended?
-- SECURITY DEFINER so policies and definer functions can consult the
-- suspension table without the caller having any grant on it. Deliberately
-- NOT granted to anon/authenticated — only other definer functions use it.
create or replace function public.is_user_suspended(check_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select check_user is not null and exists (
    select 1 from public.user_suspensions s where s.user_id = check_user
  );
$$;

revoke all on function public.is_user_suspended(uuid) from public;
revoke all on function public.is_user_suspended(uuid) from anon;
revoke all on function public.is_user_suspended(uuid) from authenticated;

-- ----------------------------------------------------------------------------
-- THE central membership check — every business-table RLS policy (0001/0002)
-- goes through this function, so making it suspension-aware makes EVERY table
-- deny access to a suspended user instantly, with no policy edits and no
-- waiting for token refresh. SECURITY DEFINER + stable, as in 0001.
-- ----------------------------------------------------------------------------
create or replace function public.is_workspace_member(check_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    -- a suspended user loses access to every workspace immediately
    and not exists (
      select 1 from public.user_suspensions s where s.user_id = auth.uid()
    )
    and exists (
      select 1
      from public.workspace_members m
      where m.workspace_id = check_workspace
        and m.user_id = auth.uid()
    );
$$;

-- Same rule for the admin flag: a (somehow) suspended admin must not regain
-- panel access through the audit-log SELECT policy below.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and not exists (
      select 1 from public.user_suspensions s where s.user_id = auth.uid()
    )
    and exists (
      select 1 from public.admins a where a.user_id = auth.uid()
    );
$$;

-- Suspended users cannot see their own memberships: the app resolves "no
-- workspace" and shows the suspension screen instead of onboarding, and a
-- stale client cannot re-read its membership list. The suspension check is
-- inlined (not a call to is_user_suspended) so the policy keeps working for
-- clients even though that helper stays un-granted — the subquery sees only
-- the caller's own suspension row through user_suspensions' RLS.
drop policy if exists members_self_select on public.workspace_members;
create policy members_self_select on public.workspace_members
  for select using (
    user_id = auth.uid()
    and not exists (
      select 1 from public.user_suspensions s where s.user_id = auth.uid()
    )
  );

-- Creating a workspace is refused for suspended users (the RPC is the only
-- workspace-creation path — see 0002).
drop function if exists public.create_workspace(text, text);
create or replace function public.create_workspace(workspace_name text, member_name text default 'Owner')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workspace uuid;
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'You must be signed in to create a workspace.';
  end if;
  if public.is_user_suspended(v_user) then
    raise exception using errcode = 'P0001',
      message = 'Your account is suspended. Workspace creation is disabled — contact support for help.';
  end if;
  if workspace_name is null or char_length(btrim(workspace_name)) < 1 or char_length(btrim(workspace_name)) > 80 then
    raise exception 'Workspace name must be between 1 and 80 characters.';
  end if;
  insert into public.workspaces (name, currency) values (btrim(workspace_name), 'BDT') returning id into v_workspace;
  insert into public.workspace_members (workspace_id, user_id, role, name)
    values (v_workspace, v_user, 'owner', coalesce(nullif(member_name, ''), 'Owner'));
  return v_workspace;
end;
$$;

revoke all on function public.create_workspace(text, text) from public;
revoke all on function public.create_workspace(text, text) from anon;
grant execute on function public.create_workspace(text, text) to authenticated;


-- ============================================================================
-- 2. Admin audit log — server writes, admins read
-- ============================================================================

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('suspend', 'unsuspend')),
  admin_user_id uuid references auth.users(id) on delete set null,
  admin_email text,
  target_user_id uuid references auth.users(id) on delete set null,
  target_email text,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_created
  on public.admin_audit_log(created_at desc);
create index if not exists idx_admin_audit_target
  on public.admin_audit_log(target_user_id, created_at desc);

alter table public.admin_audit_log enable row level security;

-- READ: admins only (public.is_admin() — which now also excludes suspended
-- accounts). WRITE: nobody over PostgREST. The Edge Function writes with the
-- service role, which bypasses RLS; there is deliberately no insert policy.
drop policy if exists admin_audit_admin_select on public.admin_audit_log;
create policy admin_audit_admin_select on public.admin_audit_log
  for select using (public.is_admin());


-- ============================================================================
-- 3. Data integrity
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 3a. The canonical invoice total, computed in SQL exactly like the app:
--     subtotal − discount + tax, money in integer minor units, percent-point
--     values clamped to 0–100 the way the app's clampPercent does.
-- ----------------------------------------------------------------------------
create or replace function public.invoice_total_minor(inv public.invoices)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  with items as (
    select coalesce(sum(i.quantity * i.unit_price), 0)::numeric as subtotal
    from public.invoice_items i
    where i.invoice_id = inv.id
  ),
  disc as (
    select subtotal,
           case inv.discount_type
             when 'percent' then round(subtotal * least(greatest(inv.discount_value, 0), 100) / 100)
             when 'fixed'   then least(round(inv.discount_value), subtotal)
             else 0::numeric
           end as discount
    from items
  ),
  taxed as (
    select subtotal - discount as taxable_base
    from disc
  )
  select t.taxable_base
       + case inv.tax_type
           when 'percent' then round(t.taxable_base * least(greatest(inv.tax_value, 0), 100) / 100)
           when 'fixed'   then round(inv.tax_value)
           else 0::numeric
         end
  from taxed t;
$$;

-- ----------------------------------------------------------------------------
-- 3b. The payment cap: recorded payments may never exceed the invoice total.
--
--     One guard, three deferred constraint triggers (payments insert/update,
--     line items insert/update/delete, invoice discount/tax update) so the
--     check always sees the FINAL committed state — an edit that replaces
--     line items in two steps cannot slip through a transient state.
--
--     Concurrency: every evaluation takes a row lock (FOR UPDATE) on the
--     invoice, so two concurrent payment inserts serialise; the second one
--     re-reads the payment sum AFTER the first has committed and is rejected
--     if the combined amount would exceed the total.
--
--     Rounding: the app computes the total in binary floats and rounds once;
--     Postgres math is exact. The cap is ceil(exact_total) — the smallest
--     integer minor-unit amount that is never BELOW the true total — so a
--     payment the app itself considers valid is never rejected, while any
--     overpayment of a whole minor unit or more always is.
-- ----------------------------------------------------------------------------
create or replace function public.guard_invoice_payment_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice uuid;
  v_inv public.invoices;
  v_total numeric;
  v_paid numeric;
begin
  -- plpgsql IF (not a SQL CASE expression): a record field is resolved in
  -- every branch of a CASE at plan time, and invoices rows have no
  -- invoice_id field.
  if tg_table_name = 'invoices' then
    v_invoice := new.id;
  else
    v_invoice := new.invoice_id;
  end if;

  select * into v_inv from public.invoices where id = v_invoice for update;
  if not found then
    return coalesce(new, old);
  end if;

  v_total := public.invoice_total_minor(v_inv);
  select coalesce(sum(p.amount), 0)::numeric into v_paid
    from public.invoice_payments p
    where p.invoice_id = v_invoice;

  if v_paid > ceil(v_total) then
    raise exception using errcode = 'P0001',
      message = format(
        'Payments on invoice %s total %s, which exceeds the invoice total %s. Record a smaller amount or edit the invoice first.',
        v_invoice, v_paid::text, ceil(v_total)::text
      );
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists guard_invoice_payments_cap on public.invoice_payments;
create constraint trigger guard_invoice_payments_cap
  after insert or update on public.invoice_payments
  deferrable initially deferred
  for each row execute function public.guard_invoice_payment_cap();

drop trigger if exists guard_invoice_items_cap on public.invoice_items;
create constraint trigger guard_invoice_items_cap
  after insert or update or delete on public.invoice_items
  deferrable initially deferred
  for each row execute function public.guard_invoice_payment_cap();

drop trigger if exists guard_invoice_totals_cap on public.invoices;
create constraint trigger guard_invoice_totals_cap
  after update of discount_type, discount_value, tax_type, tax_value
  on public.invoices
  deferrable initially deferred
  for each row execute function public.guard_invoice_payment_cap();

-- Refuse to install the guard over data that already violates it — abort with
-- the offending count so the operator can fix the data instead of inheriting
-- a silently-broken guarantee.
do $$
declare
  v_bad integer;
begin
  select count(*) into v_bad
  from public.invoices inv
  where ceil(public.invoice_total_minor(inv)) < (
    select coalesce(sum(p.amount), 0)::numeric
    from public.invoice_payments p
    where p.invoice_id = inv.id
  );
  if v_bad > 0 then
    raise exception using errcode = 'P0001',
      message = format(
        'Migration 0006: %s invoice(s) already have payments exceeding their total. Correct those invoices (edit totals or remove payments) and re-run this migration.',
        v_bad
      );
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3c. Cross-workspace references: invoice_id, lead_id, product_id and
--     customer_id must belong to the SAME workspace as the row referencing
--     them. A forged cross-workspace id from the browser is rejected by the
--     database, not only by the UI's dropdowns.
-- ----------------------------------------------------------------------------

create or replace function public.assert_reference_same_workspace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent text;
  v_column text;
  v_ref uuid;
  v_bad boolean;
begin
  case tg_table_name
    when 'invoices'         then v_parent := 'customers'; v_column := 'customer_id';
    when 'complaints'       then v_parent := 'customers'; v_column := 'customer_id';
    when 'invoice_items'    then v_parent := 'invoices';  v_column := 'invoice_id';
    when 'invoice_payments' then v_parent := 'invoices';  v_column := 'invoice_id';
    when 'stock_movements'  then v_parent := 'products';  v_column := 'product_id';
    when 'lead_interactions' then v_parent := 'leads';    v_column := 'lead_id';
    else
      raise exception 'assert_reference_same_workspace: unexpected table %', tg_table_name;
  end case;

  -- complaints.customer_id is nullable (ON DELETE SET NULL). The record is
  -- passed via USING — a plpgsql variable is invisible to dynamic SQL itself.
  execute format('select ($1 ->> %L)::uuid', v_column) into v_ref using to_jsonb(new);
  if v_ref is null then
    return new;
  end if;

  execute format(
    'select exists (
       select 1 from public.%I p
       where p.id = $1 and p.workspace_id is distinct from $2
     )',
    v_parent
  ) into v_bad using v_ref, new.workspace_id;

  if v_bad then
    raise exception using errcode = '23514',
      message = format(
        'Invalid reference: %s %s does not belong to workspace %s.',
        v_column, v_ref, new.workspace_id
      );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_invoices_ref_workspace on public.invoices;
create trigger trg_invoices_ref_workspace
  before insert or update on public.invoices
  for each row execute function public.assert_reference_same_workspace();

drop trigger if exists trg_complaints_ref_workspace on public.complaints;
create trigger trg_complaints_ref_workspace
  before insert or update on public.complaints
  for each row execute function public.assert_reference_same_workspace();

drop trigger if exists trg_invoice_items_ref_workspace on public.invoice_items;
create trigger trg_invoice_items_ref_workspace
  before insert or update on public.invoice_items
  for each row execute function public.assert_reference_same_workspace();

drop trigger if exists trg_invoice_payments_ref_workspace on public.invoice_payments;
create trigger trg_invoice_payments_ref_workspace
  before insert or update on public.invoice_payments
  for each row execute function public.assert_reference_same_workspace();

drop trigger if exists trg_stock_movements_ref_workspace on public.stock_movements;
create trigger trg_stock_movements_ref_workspace
  before insert or update on public.stock_movements
  for each row execute function public.assert_reference_same_workspace();

drop trigger if exists trg_lead_interactions_ref_workspace on public.lead_interactions;
create trigger trg_lead_interactions_ref_workspace
  before insert or update on public.lead_interactions
  for each row execute function public.assert_reference_same_workspace();
