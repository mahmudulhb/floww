-- ============================================================================
-- Floww — migration 0005: admin accounts (support panel)
--
-- Introduces a global admin flag. Admins can open the /admin panel: the list
-- of every user account and its workspace, plus a server-generated sign-in
-- link for support impersonation (Edge Functions verify this table with the
-- service-role key before doing anything).
--
-- HOW YOU BECOME ADMIN
-- --------------------
-- The FIRST user who creates a workspace is promoted automatically (trigger
-- below) — deploy, sign up, create your workspace, done: you are admin.
--
-- Additional or later admins are added manually (SQL), so no app user can
-- ever grant themselves admin:
--
--   insert into public.admins (user_id)
--   values ('<auth user uuid>')
--   on conflict (user_id) do nothing;
--
-- Demoting:
--
--   delete from public.admins where user_id = '<uuid>';
-- ============================================================================

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

-- Users may check ONLY their own admin flag (so the UI can show /admin).
-- Insert/delete happen exclusively via the service role / SQL — there is
-- deliberately NO insert policy for authenticated users.
drop policy if exists admins_self_select on public.admins;
create policy admins_self_select on public.admins
  for select using (user_id = auth.uid());

-- Convenience for policies / edge functions: is the current DB user an admin?
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins a where a.user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;

-- ----------------------------------------------------------------------------
-- Bootstrap: the first workspace owner becomes the deployment admin.
--
-- Fresh deployment: no workspaces exist when this migration runs, so the
-- trigger below fires when the first owner membership is inserted
-- (public.create_workspace writes it) and promotes that user.
--
-- Existing deployment (workspaces already exist when this migration runs):
-- promote the earliest workspace owner right away, so there is always an
-- admin to sign in with. Order is deterministic (created_at, then user_id).
-- ----------------------------------------------------------------------------

-- 1) Existing deployments: earliest owner becomes admin immediately.
insert into public.admins (user_id, note)
select m.user_id, 'bootstrap: earliest workspace owner'
from public.workspace_members m
where m.role = 'owner'
order by m.created_at asc, m.user_id asc
limit 1
on conflict (user_id) do nothing;

-- 2) Fresh deployments: promote the first owner when they appear.
create or replace function public.promote_first_owner_as_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = 'owner' and not exists (select 1 from public.admins) then
    insert into public.admins (user_id, note)
    values (new.user_id, 'bootstrap: first workspace owner');
  end if;
  return new;
end;
$$;

drop trigger if exists workspace_members_admin_bootstrap on public.workspace_members;
create trigger workspace_members_admin_bootstrap
after insert on public.workspace_members
for each row execute function public.promote_first_owner_as_admin();
