-- ============================================================================
-- Floww — initial schema
-- Business command center for small businesses.
--
-- Conventions
--   * Money is stored as BIGINT integer minor units (poisha for BDT, cents for USD).
--     Never REAL/NUMERIC floats for money.
--   * Business dates (issue_date, due_date, follow-ups) are DATE columns; the app
--     compares them against the user's LOCAL date, so no timezone drift.
--   * Every business row carries workspace_id and is protected by RLS.
--   * Stock/reorder status and invoice "overdue" are DERIVED in the app from
--     current_stock vs reorder_level and due_date vs balance — never stored, so
--     they can never contradict the records.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ------------------------------- workspaces ---------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  currency text not null default 'BDT' check (currency in ('BDT','USD','EUR','GBP','INR')),
  allow_negative_stock boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  name text,
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index if not exists idx_workspace_members_user on public.workspace_members(user_id);

-- -------------------------------- customers ---------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  phone text,
  email text,
  company text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_workspace on public.customers(workspace_id);
create index if not exists idx_customers_phone on public.customers(workspace_id, phone);

-- --------------------------------- invoices ---------------------------------
-- base_status is only 'draft' | 'sent'. Paid / partial / overdue are DERIVED from
-- invoice_payments and due_date so stored status can never contradict payments.
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  number text not null,
  customer_id uuid not null references public.customers(id) on delete restrict,
  issue_date date not null,
  due_date date not null,
  base_status text not null default 'draft' check (base_status in ('draft','sent')),
  discount_type text not null default 'none' check (discount_type in ('none','percent','fixed')),
  discount_value bigint not null default 0 check (discount_value >= 0),
  tax_type text not null default 'none' check (tax_type in ('none','percent','fixed')),
  tax_value bigint not null default 0 check (tax_value >= 0),
  tax_label text not null default '',
  notes text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, number),
  check (base_status = 'draft' or sent_at is not null) -- sent invoices must carry sent_at
);

create index if not exists idx_invoices_workspace on public.invoices(workspace_id);
create index if not exists idx_invoices_customer on public.invoices(workspace_id, customer_id);
create index if not exists idx_invoices_due on public.invoices(workspace_id, due_date);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text not null check (char_length(description) between 1 and 200),
  quantity numeric not null check (quantity > 0),
  unit_price bigint not null check (unit_price >= 0)
);

create index if not exists idx_invoice_items_invoice on public.invoice_items(invoice_id);

create table if not exists public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  amount bigint not null check (amount > 0),
  paid_at date not null default current_date,
  method text not null default 'cash' check (method in ('cash','bank_transfer','mobile_payment','other')),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_invoice_payments_invoice on public.invoice_payments(invoice_id);

-- --------------------------------- products ---------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  sku text not null,
  category text not null default 'General',
  description text,
  current_stock numeric not null default 0 check (current_stock >= -1000000),
  reorder_level numeric not null default 0 check (reorder_level >= 0),
  unit_cost bigint not null default 0 check (unit_cost >= 0),
  selling_price bigint not null default 0 check (selling_price >= 0),
  unit_label text not null default 'pcs' check (char_length(unit_label) between 1 and 16),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, sku)
);

create index if not exists idx_products_workspace on public.products(workspace_id) where archived = false;

-- Immutable movement log. Stock level is a product column, but every change must
-- leave a movement trail — the data clients write the movement row and the new
-- stock level together on every adjustment.
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  delta numeric not null,
  reason text not null check (reason in ('initial','stock_in','stock_out','adjustment','wastage','return')),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_product on public.stock_movements(product_id, created_at desc);

-- ----------------------------- pricing scenarios ----------------------------
create table if not exists public.pricing_scenarios (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  product_name text not null,
  unit_variable_cost bigint not null check (unit_variable_cost >= 0),
  fixed_costs bigint not null check (fixed_costs >= 0),
  target_margin_pct numeric not null check (target_margin_pct >= 0 and target_margin_pct < 100),
  planned_volume numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pricing_workspace on public.pricing_scenarios(workspace_id);

-- ----------------------------------- leads ----------------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  business text,
  contact_detail text not null check (char_length(contact_detail) between 1 and 200),
  source text not null default 'other' check (source in ('facebook','website','referral','walk_in','other')),
  potential_value bigint check (potential_value >= 0),
  stage text not null default 'new' check (stage in ('new','contacted','qualified','proposal','won','lost')),
  notes text,
  next_follow_up_date date,
  last_contacted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_leads_workspace on public.leads(workspace_id);
create index if not exists idx_leads_followup on public.leads(workspace_id, next_follow_up_date);

create table if not exists public.lead_interactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  type text not null default 'other' check (type in ('call','message','meeting','email','other')),
  note text not null check (char_length(note) between 1 and 500),
  next_follow_up_date date,
  created_at timestamptz not null default now()
);

create index if not exists idx_lead_interactions_lead on public.lead_interactions(lead_id, created_at desc);

-- -------------------------------- complaints --------------------------------
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null default '',
  message text not null check (char_length(message) between 1 and 2000),
  category text not null default 'other' check (category in ('delivery','product_quality','payment_refund','service','other')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'new' check (status in ('new','in_progress','waiting_customer','resolved')),
  assigned_to text,
  flagged boolean not null default false,
  matched_rules jsonb,
  reply_draft text,
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_complaints_workspace on public.complaints(workspace_id);
create index if not exists idx_complaints_status on public.complaints(workspace_id, status);

-- ------------------------------- activity logs ------------------------------
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor text not null default '',
  action text not null,
  entity_type text not null,
  entity_id uuid,
  summary text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_workspace on public.activity_logs(workspace_id, created_at desc);

-- ============================== updated_at touch =============================
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_workspaces_touch on public.workspaces;
create trigger trg_workspaces_touch before update on public.workspaces for each row execute function public.touch_updated_at();
drop trigger if exists trg_customers_touch on public.customers;
create trigger trg_customers_touch before update on public.customers for each row execute function public.touch_updated_at();
drop trigger if exists trg_invoices_touch on public.invoices;
create trigger trg_invoices_touch before update on public.invoices for each row execute function public.touch_updated_at();
drop trigger if exists trg_products_touch on public.products;
create trigger trg_products_touch before update on public.products for each row execute function public.touch_updated_at();
drop trigger if exists trg_pricing_touch on public.pricing_scenarios;
create trigger trg_pricing_touch before update on public.pricing_scenarios for each row execute function public.touch_updated_at();
drop trigger if exists trg_leads_touch on public.leads;
create trigger trg_leads_touch before update on public.leads for each row execute function public.touch_updated_at();
drop trigger if exists trg_complaints_touch on public.complaints;
create trigger trg_complaints_touch before update on public.complaints for each row execute function public.touch_updated_at();

-- ========================== Row Level Security ==============================
-- Assumption: every business table row belongs to exactly one workspace and a
-- user may only touch rows of workspaces they are a member of. All policies go
-- through this single membership check so the rule is impossible to bypass by
-- sending a forged workspace_id from the browser.

create or replace function public.is_workspace_member(check_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = check_workspace
      and m.user_id = auth.uid()
  );
$$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.customers enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_payments enable row level security;
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.pricing_scenarios enable row level security;
alter table public.leads enable row level security;
alter table public.lead_interactions enable row level security;
alter table public.complaints enable row level security;
alter table public.activity_logs enable row level security;

-- Workspaces: readable/updatable by members. There is deliberately NO insert policy:
-- a brand-new workspace cannot have members yet, so a membership check on insert can
-- never pass. New workspaces are created through public.create_workspace() below,
-- which writes the workspace and its owner membership in one transaction.
drop policy if exists workspaces_member_select on public.workspaces;
create policy workspaces_member_select on public.workspaces
  for select using (public.is_workspace_member(id));
drop policy if exists workspaces_member_insert on public.workspaces;
drop policy if exists workspaces_member_update on public.workspaces;
create policy workspaces_member_update on public.workspaces
  for update using (public.is_workspace_member(id)) with check (public.is_workspace_member(id));

-- Membership rows: a user sees their own memberships. Only an EXISTING member of a
-- workspace may add a member to it — a bare "user_id = auth.uid()" check would let
-- any signed-in person join any workspace by inserting a row for themselves.
drop policy if exists members_self_select on public.workspace_members;
create policy members_self_select on public.workspace_members
  for select using (user_id = auth.uid());
drop policy if exists members_by_members_insert on public.workspace_members;
create policy members_by_members_insert on public.workspace_members
  for insert with check (public.is_workspace_member(workspace_id));

-- Create a workspace owned by the caller. SECURITY DEFINER is required for the same
-- chicken-and-egg reason; the function only ever creates a workspace for auth.uid()
-- and immediately makes that user its owner.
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

-- Business tables: full CRUD for members only. One pattern per table.
do $$
declare
  t text;
begin
  foreach t in array array[
    'customers','invoices','invoice_items','invoice_payments','products',
    'stock_movements','pricing_scenarios','leads','lead_interactions',
    'complaints','activity_logs'
  ]
  loop
    execute format('drop policy if exists %I_member_select on public.%I', t, t);
    execute format('create policy %I_member_select on public.%I for select using (public.is_workspace_member(workspace_id))', t, t);
    execute format('drop policy if exists %I_member_insert on public.%I', t, t);
    execute format('create policy %I_member_insert on public.%I for insert with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('drop policy if exists %I_member_update on public.%I', t, t);
    execute format('create policy %I_member_update on public.%I for update using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('drop policy if exists %I_member_delete on public.%I', t, t);
    execute format('create policy %I_member_delete on public.%I for delete using (public.is_workspace_member(workspace_id))', t, t);
  end loop;
end;
$$;
