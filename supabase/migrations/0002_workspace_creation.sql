-- ============================================================================
-- Floww — migration 0002: workspace creation + membership hardening
--
-- Fixes two problems in 0001_init.sql:
--   1. The workspaces INSERT policy required membership in the workspace being
--      inserted, which can never exist yet — so no user could ever create one.
--      Creation now goes through public.create_workspace(), which writes the
--      workspace and its owner membership atomically.
--   2. The workspace_members INSERT policy only checked user_id = auth.uid(),
--      which let any signed-in user add themselves to any workspace. Only
--      existing members may add members now.
--
-- Safe to run on a database that already has 0001 applied. Running 0001 again
-- afterwards is also fine (both files converge on the same definitions).
-- ============================================================================

drop policy if exists workspaces_member_insert on public.workspaces;

drop policy if exists members_self_insert on public.workspace_members;
drop policy if exists members_by_members_insert on public.workspace_members;
create policy members_by_members_insert on public.workspace_members
  for insert with check (public.is_workspace_member(workspace_id));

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
