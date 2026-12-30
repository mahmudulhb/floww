#!/usr/bin/env python3
"""
Verify the Floww SQL migrations (0001–0006) against a REAL PostgreSQL.

Supabase is emulated with the pieces migrations actually depend on:
  * an `auth` schema with users table, auth.uid() (from the JWT claim GUC),
  * anon / authenticated / service_role roles with Supabase-style grants
    (service_role gets BYPASSRLS, like the real platform),
  * sessions impersonated by setting role + request.jwt.claim.* inside a
    transaction, exactly how PostgREST presents a caller to the database.

Every behavioral guarantee of migration 0006 is exercised:
  RLS isolation, suspension (instant data loss, workspace-creation refusal,
  membership hiding, self-read of the reason, restore), payment cap (basic,
  concurrency race, invoice edited down, items replaced), cross-workspace
  references (user path AND service-role path), audit-log read/write policy,
  workspace cascade deletes, SQL/JS total-rounding parity, idempotency.

Usage: python3 pg_test_rig.py /path/to/floww-clean-copy
Exit code 0 = all tests pass.
"""
import os
import subprocess
import sys

import pgserver

PROJECT = os.path.abspath(sys.argv[1])
MIGRATIONS_DIR = os.path.join(PROJECT, "supabase", "migrations")
DB = "floww_test"

results = []


def record(name, ok, detail=""):
    results.append(ok)
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail and not ok else ""))


# ---------------------------------------------------------------- plumbing --
server = pgserver.get_server("/tmp/floww-pgdata")
base_uri = server.get_uri()  # ...://postgres@/postgres?host=<socketdir>
db_uri = base_uri.replace("/postgres?", f"/{DB}?")

bindir = os.path.join(os.path.dirname(pgserver.__file__), "pginstall", "bin")
PSQL = os.path.join(bindir, "psql")


def psql(sql, uri=db_uri, on_error_stop=True):
    # -A -t: unaligned, tuples-only -> machine-readable stdout ("1", "uuid|email")
    cmd = [PSQL, uri, "-X", "-q", "-A", "-t"]
    if on_error_stop:
        cmd += ["-v", "ON_ERROR_STOP=1"]
    cmd += ["-c", sql]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    return proc.returncode, proc.stdout, proc.stderr


def as_role_and_claims(role, user_id, sql, commit=True):
    """Run SQL inside a transaction as a Supabase-emulated session."""
    claims = (
        f"SET LOCAL request.jwt.claim.sub = '{user_id}';\n"
        f"SET LOCAL request.jwt.claim.role = '{role}';\n"
        if user_id
        else ""
    )
    end = "COMMIT;" if commit else "ROLLBACK;"
    return psql(f"BEGIN;\nSET LOCAL role {role};\n{claims}{sql}\n{end}")


def as_user(user_id, sql, commit=True):
    return as_role_and_claims("authenticated", user_id, sql, commit)


def as_service(sql, commit=True):
    return as_role_and_claims("service_role", None, sql, commit)


def scalar(user_id, sql):
    rc, out, err = as_user(user_id, sql + "\nROLLBACK;")
    if rc != 0:
        raise RuntimeError(f"scalar query failed: {err}")
    return out.strip()


def expect_error(user_id, sql, fragment, commit=True, role="authenticated"):
    rc, out, err = as_role_and_claims(role, user_id, sql, commit)
    return rc != 0 and fragment.lower() in err.lower(), (rc, err)


# ------------------------------------------------------------------- setup --
server.psql(f"DROP DATABASE IF EXISTS {DB};")
server.psql(f"CREATE DATABASE {DB};")

STUB_SQL = r"""
create extension if not exists pgcrypto;

-- Supabase-shaped auth schema -------------------------------------------
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  encrypted_password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_sign_in_at timestamptz,
  banned_until timestamptz,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claim.role', true), '')
$$;

-- Supabase roles + default grants (idempotent: roles are cluster-wide) ----
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end $$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant all on all tables in schema auth to service_role;  -- service_role reads auth schema on Supabase
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all functions in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
"""
rc, out, err = psql(STUB_SQL)
record("Supabase stub schema", rc == 0, err)

for f in sorted(os.listdir(MIGRATIONS_DIR)):
    if not f.endswith(".sql"):
        continue
    path = os.path.join(MIGRATIONS_DIR, f)
    with open(path) as fh:
        sql = fh.read()
    rc, out, err = psql(sql)
    record(f"migration {f} applies cleanly", rc == 0, err)

# Seed two workspaces with users (service-role path, like the Edge Functions).
rc, _, err = as_service(
    """
insert into auth.users (email) values ('admin@floww.test'), ('owner-a@floww.test'),
  ('staff-a@floww.test'), ('owner-b@floww.test');

insert into public.workspaces (id, name) values ('11111111-1111-1111-1111-111111111111', 'Workspace A')
  , ('22222222-2222-2222-2222-222222222222', 'Workspace B');

insert into public.workspace_members (workspace_id, user_id, role, name)
select '11111111-1111-1111-1111-111111111111'::uuid, u.id, 'owner', u.email
from auth.users u where u.email in ('admin@floww.test', 'owner-a@floww.test', 'staff-a@floww.test')
  union all
select '22222222-2222-2222-2222-222222222222'::uuid, u.id, 'owner', u.email
from auth.users u where u.email = 'owner-b@floww.test';

-- bootstrap admins exactly like migration 0005's trigger would
insert into public.admins (user_id, note)
select m.user_id, 'bootstrap' from public.workspace_members m
where m.workspace_id = '11111111-1111-1111-1111-111111111111' and m.role = 'owner'
order by m.created_at asc limit 1
on conflict do nothing;

insert into public.customers (id, workspace_id, name) values
  ('aaaa1111-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Customer A1'),
  ('aaaa1111-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Customer B1');

insert into public.products (id, workspace_id, name, sku) values
  ('bbbb2222-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Widget A', 'WID-A'),
  ('bbbb2222-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Widget B', 'WID-B');

insert into public.leads (id, workspace_id, name, contact_detail) values
  ('cccc3333-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Lead B1', 'phone-b');
"""
)
record("seed users, workspaces, reference data", rc == 0, err)

rc, out, err = psql("select id, email from auth.users order by email;")
if rc != 0:
    print(f"[FAIL] listing users — {err}")
    sys.exit(1)
USERS = {}
for line in out.strip().splitlines():
    if not line.strip():
        continue
    uid, email = line.split("|", 1)
    USERS[email] = uid
ADMIN = USERS["admin@floww.test"]
OWNER_A = USERS["owner-a@floww.test"]
STAFF_A = USERS["staff-a@floww.test"]
OWNER_B = USERS["owner-b@floww.test"]
WS_A = "11111111-1111-1111-1111-111111111111"
WS_B = "22222222-2222-2222-2222-222222222222"
CUST_A = "aaaa1111-0000-0000-0000-000000000001"
CUST_B = "aaaa1111-0000-0000-0000-000000000002"
PROD_A = "bbbb2222-0000-0000-0000-000000000001"
PROD_B = "bbbb2222-0000-0000-0000-000000000002"

# -------------------------------------------------------------- RLS sanity --
rc, out, err = as_user(OWNER_A, "select count(*) from public.customers;")
record("owner A sees own workspace rows", rc == 0 and out.strip() == "1", err or out)
rc, out, err = as_user(OWNER_A, "select count(*) from public.customers where workspace_id = '%s';" % WS_B)
record("owner A cannot read workspace B rows (RLS)", rc == 0 and out.strip() == "0", err or out)
rc, out, err = as_user(OWNER_A, "select count(*) from public.workspace_members;")
record("owner A sees own membership rows", rc == 0 and out.strip() == "1", err or out)

# ------------------------------------------- cross-workspace reference guard --
invoice_id = "dddd4444-0000-0000-0000-000000000001"
rc, out, err = as_user(
    OWNER_A,
    f"""
    insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at)
    values ('{invoice_id}', '{WS_A}', 'INV-T1', '{CUST_B}', current_date, current_date, 'sent', now());
    """,
    commit=False,
)
ok, _ = expect_error(
    OWNER_A,
    f"""
    insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at)
    values ('{invoice_id}', '{WS_A}', 'INV-T1', '{CUST_B}', current_date, current_date, 'sent', now());
    """,
    "does not belong to workspace",
    commit=False,
)
record("cross-workspace customer_id on invoice rejected", ok)

ok, _ = expect_error(
    STAFF_A,
    f"""
    insert into public.stock_movements (workspace_id, product_id, delta, reason)
    values ('{WS_A}', '{PROD_B}', 5, 'stock_in');
    """,
    "does not belong to workspace",
    commit=False,
)
record("cross-workspace product_id on stock movement rejected", ok)

ok, _ = expect_error(
    OWNER_B,
    f"""
    insert into public.lead_interactions (workspace_id, lead_id, type, note)
    values ('{WS_B}', 'cccc3333-0000-0000-0000-000000000001', 'call', 'legit note');
    """,
    "does not belong to workspace",
    commit=False,
)
# control: the same insert with the LEAD'S OWN workspace must pass
rc_ctrl, _, err_ctrl = as_user(
    OWNER_B,
    f"""
    insert into public.lead_interactions (workspace_id, lead_id, type, note)
    values ('{WS_B}', 'cccc3333-0000-0000-0000-000000000001', 'call', 'legit note');
    """,
)
record("same-workspace reference accepted (control)", rc_ctrl == 0, err_ctrl)

# Service role also goes through the trigger (RLS bypass is not a bypass here).
ok, _ = expect_error(
    None,
    f"""
    insert into public.invoices (workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at)
    values ('{WS_B}', 'INV-XWS', '{CUST_A}', current_date, current_date, 'sent', now());
    """,
    "does not belong to workspace",
    role="service_role",
)
record("cross-workspace reference rejected even for service role", ok)

# ---------------------------------------------------------- payment cap ----
as_service(
    f"""
    insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at)
    values ('{invoice_id}', '{WS_A}', 'INV-T2', '{CUST_A}', current_date, current_date + 30, 'sent', now());
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price)
    values ('{WS_A}', '{invoice_id}', 'Item 1', 1, 100000);
    """
)

# legit partial payment
rc, _, err = as_user(
    OWNER_A,
    f"""
    insert into public.invoice_payments (workspace_id, invoice_id, amount, method)
    values ('{WS_A}', '{invoice_id}', 60000, 'cash');
    """,
)
record("legit partial payment accepted", rc == 0, err)

# overpayment rejected at commit (deferred constraint trigger)
ok, (rc_over, err_over) = expect_error(
    OWNER_A,
    f"""
    insert into public.invoice_payments (workspace_id, invoice_id, amount, method)
    values ('{WS_A}', '{invoice_id}', 50000, 'cash');
    """,
    "exceeds the invoice total",
)
record("payment that exceeds the total is rejected", ok, err_over)
rc, out, _ = psql(f"select coalesce(sum(amount),0) from public.invoice_payments where invoice_id = '{invoice_id}';")
record("rejected payment leaves no residue", rc == 0 and out.strip() == "60000", out)

# invoice edited DOWN below its recorded payments -> blocked
ok, (rc_dn, err_dn) = expect_error(
    OWNER_A,
    f"update public.invoices set discount_type = 'fixed', discount_value = 50000 where id = '{invoice_id}';",
    "exceeds the invoice total",
)
record("invoice edit below recorded payments is rejected", ok, err_dn)

# line items replaced down -> blocked
ok, (rc_it, err_it) = expect_error(
    OWNER_A,
    f"""
    delete from public.invoice_items where invoice_id = '{invoice_id}';
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price)
    values ('{WS_A}', '{invoice_id}', 'Smaller item', 1, 50000);
    """,
    "exceeds the invoice total",
)
record("line items replaced below recorded payments are rejected", ok, err_it)

# ...but removing a payment first makes the same edit legal again
rc, _, err = as_user(
    OWNER_A,
    f"""
    delete from public.invoice_payments where invoice_id = '{invoice_id}' and amount = 60000;
    delete from public.invoice_items where invoice_id = '{invoice_id}';
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price)
    values ('{WS_A}', '{invoice_id}', 'Item 2', 1, 70000);
    insert into public.invoice_payments (workspace_id, invoice_id, amount, method)
    values ('{WS_A}', '{invoice_id}', 70000, 'cash');
    """,
)
record("legitimate rebalance of payments and items commits", rc == 0, err)

# ------------------------------------------- payment cap under concurrency --
race_invoice = "dddd4444-0000-0000-0000-000000000002"
as_service(
    f"""
    insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at)
    values ('{race_invoice}', '{WS_A}', 'INV-RACE', '{CUST_A}', current_date, current_date + 30, 'sent', now());
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price)
    values ('{WS_A}', '{race_invoice}', 'Race item', 1, 50000);
    insert into public.invoice_payments (workspace_id, invoice_id, amount, method)
    values ('{WS_A}', '{race_invoice}', 20000, 'cash');
    """
)
# two racing writers each pay 20000 of the 30000 remaining -> exactly one wins
def racer():
    return subprocess.Popen(
        [
            PSQL, db_uri, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c",
            f"""
            begin;
            set local role authenticated;
            set local request.jwt.claim.sub = '{OWNER_A}';
            set local request.jwt.claim.role = 'authenticated';
            insert into public.invoice_payments (workspace_id, invoice_id, amount, method)
            values ('{WS_A}', '{race_invoice}', 20000, 'cash');
            commit;
            """,
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )

p1, p2 = racer(), racer()
o1, o2 = p1.communicate(), p2.communicate()
rcs = [p1.returncode, p2.returncode]
errs = (o1[1] + o2[1]).lower()
record(
    "concurrent overpayments: exactly one wins, one rejected",
    sorted(rcs)[0] == 0 and sorted(rcs)[1] != 0 and "exceeds the invoice total" in errs,
    f"rcs={rcs} errs={errs[:300]}",
)
rc, out, _ = psql(f"select coalesce(sum(amount),0) from public.invoice_payments where invoice_id = '{race_invoice}';")
record("race leaves payments at exactly the cap (40000)", rc == 0 and out.strip() == "40000", out)

# ----------------------------------- 0007: product-linked invoice lines ------
ok, _ = expect_error(
    STAFF_A,
    f"""
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price, product_id)
    values ('{WS_A}', '{invoice_id}', 'Cross-workspace product', 1, 10000, '{PROD_B}');
    """,
    "does not belong to workspace",
    commit=False,
)
record("cross-workspace product_id on invoice line rejected", ok)

rc, _, err = as_user(
    STAFF_A,
    f"""
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price, product_id)
    values ('{WS_A}', '{invoice_id}', 'Linked product', 2, 10000, '{PROD_A}');
    insert into public.stock_movements (workspace_id, product_id, delta, reason, note)
    values ('{WS_A}', '{PROD_A}', -2, 'sale', 'Sale — invoice INV-T2');
    """,
)
record("same-workspace product line + 'sale' movement accepted", rc == 0, err)

ok, _ = expect_error(
    STAFF_A,
    f"""
    insert into public.stock_movements (workspace_id, product_id, delta, reason)
    values ('{WS_A}', '{PROD_A}', -1, 'unknown_reason');
    """,
    "violates check constraint",
    commit=False,
)
record("unknown movement reason still rejected by the check", ok)

# ------------------------------------------------- rounding parity (SQL vs JS)
rc_seed, _, err_seed = as_service(
    f"""
    insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date,
                                 base_status, sent_at, discount_type, discount_value, tax_type, tax_value)
    values ('dddd4444-0000-0000-0000-000000000003', '{WS_A}', 'INV-PCT', '{CUST_A}', current_date, current_date,
            'sent', now(), 'percent', 12.5, 'percent', 7.5);
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price) values
      ('{WS_A}', 'dddd4444-0000-0000-0000-000000000003', 'Fractional A', 3, 66834),
      ('{WS_A}', 'dddd4444-0000-0000-0000-000000000003', 'Fractional B', 1.5, 125000);
    """
)
rc, out, err = psql(
    "select public.invoice_total_minor(inv)::text from public.invoices inv where inv.id = 'dddd4444-0000-0000-0000-000000000003';"
)
if rc_seed != 0 or rc != 0:
    record("rounding-parity fixture", False, f"seed rc={rc_seed} {err_seed} | select rc={rc} {err}")
    sql_total = None
else:
    sql_total = round(float(out.strip()))
# replicate the app math exactly (JS float64 + Math.round)
items = [(3, 66834), (1.5, 125000)]
def js_round(x):
    return int(x + 0.5) if x >= 0 else -int(-x + 0.5)
subtotal = js_round(sum(q * p for q, p in items))
discount = js_round(subtotal * 12.5 / 100)
tax = js_round((subtotal - discount) * 7.5 / 100)
js_total = subtotal - discount + tax
record("invoice_total_minor matches the app's rounding (7.5% VAT case)", sql_total == js_total, f"sql={sql_total} js={js_total}")

# ---------------------------------------------------------------- suspension
rc, _, err = as_service(
    f"""
    insert into public.user_suspensions (user_id, reason, suspended_by)
    values ('{STAFF_A}', 'Recorded test reason: fraudulent invoices.', '{ADMIN}');
    """
)
record("service role can suspend (row written)", rc == 0, err)

rc, out, err = as_user(STAFF_A, "select count(*) from public.invoices;")
record("suspended user loses data access immediately (RLS)", rc == 0 and out.strip() == "0", err or out)
rc, out, err = as_user(STAFF_A, "select count(*) from public.workspace_members;")
record("suspended user sees no membership rows", rc == 0 and out.strip() == "0", err or out)
ok, (rc_cw, err_cw) = expect_error(
    STAFF_A,
    "select public.create_workspace('Sneaky workspace');",
    "suspended",
    commit=False,
)
record("suspended user cannot create a workspace (RPC)", ok, err_cw)
rc, out, err = as_user(STAFF_A, "select reason from public.user_suspensions;")
record("suspended user can read their own reason", rc == 0 and "fraudulent invoices" in out, err or out)
rc, out, err = as_user(OWNER_A, "select count(*) from public.user_suspensions;")
record("other users cannot see suspension rows", rc == 0 and out.strip() == "0", err or out)
ok, (_, err_ins) = expect_error(
    OWNER_A,
    f"insert into public.user_suspensions (user_id, reason) values ('{OWNER_B}', 'nope');",
    "row-level security",
    commit=False,
)
record("no client can write suspension rows (no insert policy)", ok, err_ins)
ok, (_, err_call) = expect_error(
    OWNER_A,
    "select public.is_user_suspended();",
    "permission denied",
    commit=False,
)
record("is_user_suspended is not executable by clients", ok, err_call)

# restore
rc, _, err = as_service(f"delete from public.user_suspensions where user_id = '{STAFF_A}';")
rc2, out, err2 = as_user(STAFF_A, "select count(*) from public.invoices;")
record(
    "unsuspension restores data access",
    rc == 0 and rc2 == 0 and out.strip() != "0",
    err or err2 or out,
)

# ----------------------------------------------------------------- audit log
as_service(
    f"""
    insert into public.admin_audit_log (action, admin_user_id, admin_email, target_user_id, target_email, reason)
    values ('suspend', '{ADMIN}', 'admin@floww.test', '{STAFF_A}', 'staff-a@floww.test', 'test reason');
    """
)
rc, out, err = as_user(OWNER_A, "select count(*) from public.admin_audit_log;")
record("audit log hidden from non-admins", rc == 0 and out.strip() == "0", err or out)
rc, out, err = as_user(ADMIN, "select count(*) from public.admin_audit_log;")
record("audit log readable by admins", rc == 0 and out.strip() == "1", err or out)
ok, (_, err_wr) = expect_error(
    ADMIN,
    f"""
    insert into public.admin_audit_log (action, admin_user_id, target_user_id, reason)
    values ('suspend', '{ADMIN}', '{STAFF_A}', 'admin cannot write audit');
    """,
    "row-level security",
    commit=False,
)
record("even admins cannot write the audit log (server-only)", ok, err_wr)

# -------------------------------------------- workspace deletion (cascades) --
rc, _, err = as_service(f"delete from public.workspaces where id = '{WS_B}';")
record("workspace deletion with invoices still cascades", rc == 0, err)
rc, out, _ = psql(f"select count(*) from public.invoices where workspace_id = '{WS_B}';")
record("cascade removed workspace B invoices", rc == 0 and out.strip() == "0", out)

# --------------------------------------------------------------- idempotency --
for fname in ("0006_admin_suspension_integrity.sql", "0007_invoice_product_stock.sql"):
    with open(os.path.join(MIGRATIONS_DIR, fname)) as fh:
        rc, _, err = psql(fh.read())
    record(f"migration {fname} re-runs cleanly (idempotent)", rc == 0, err)

print()
passed = sum(results)
print(f"{passed}/{len(results)} checks passed")
sys.exit(0 if passed == len(results) else 1)
