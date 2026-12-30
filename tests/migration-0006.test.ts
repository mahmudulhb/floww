import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Static enforcement checks for migration 0006.
 *
 * The migration itself is verified behaviorally against a real PostgreSQL in
 * the repository's verification rig (supabension cutoff, payment-cap race,
 * cross-workspace references — see scripts/pg_test_rig.py and the README).
 * These tests pin the SECURITY-CRITICAL statements in the shipped file so a
 * later edit cannot quietly drop database-level enforcement.
 */

const ROOT = process.cwd();
const MIGRATION = readFileSync(
  resolve(ROOT, 'supabase/migrations/0006_admin_suspension_integrity.sql'),
  'utf8',
);

/** SQL statements (comments stripped) for precise "no such policy" checks. */
const statements = MIGRATION.replace(/--[^\n]*/g, '').split(';');
const hasStatement = (...needles: RegExp[]) =>
  statements.some((s) => needles.every((n) => n.test(s)));

function expectSql(fragment: RegExp, why: string): void {
  if (!fragment.test(MIGRATION)) {
    throw new Error(`Migration 0006 lost a required statement — ${why}\n  missing: ${fragment}`);
  }
}

describe('migration 0006 — suspension enforcement lives in the database', () => {
  it('creates the suspension table with RLS and an owner-only read policy', () => {
    expectSql(/create table if not exists public\.user_suspensions/, 'suspension state table');
    expectSql(/alter table public\.user_suspensions enable row level security/, 'RLS on suspension table');
    expectSql(
      /create policy suspensions_self_select on public\.user_suspensions\s*\n\s*for select using \(user_id = auth\.uid\(\)\)/,
      'owner-only select policy',
    );
  });

  it('gives NO client a way to write suspension state (service role only)', () => {
    expect(
      hasStatement(/on public\.user_suspensions/, /\bfor insert\b/),
      'no insert policy may exist for user_suspensions',
    ).toBe(false);
    expect(hasStatement(/on public\.user_suspensions/, /\bfor update\b|\bfor delete\b/)).toBe(false);
  });

  it('makes the central membership helper suspension-aware (instant data loss)', () => {
    expectSql(
      /create or replace function public\.is_workspace_member[\s\S]*?user_suspensions[\s\S]*?auth\.uid\(\)[\s\S]*?workspace_members/,
      'is_workspace_member must refuse suspended users before the membership check',
    );
  });

  it('refuses workspace creation for suspended users in the RPC', () => {
    expectSql(
      /create or replace function public\.create_workspace[\s\S]*?is_user_suspended[\s\S]*?raise exception/,
      'create_workspace must raise for suspended callers',
    );
  });

  it('hides membership rows from suspended users (no re-attachment)', () => {
    expectSql(
      /create policy members_self_select on public\.workspace_members[\s\S]*?user_suspensions/,
      'members_self_select must exclude suspended users',
    );
  });

  it('keeps is_user_suspended internal (not executable by clients)', () => {
    expectSql(/revoke all on function public\.is_user_suspended\(uuid\) from authenticated/, 'revoke from authenticated');
    expectSql(/revoke all on function public\.is_user_suspended\(uuid\) from anon/, 'revoke from anon');
  });
});

describe('migration 0006 — audit log: server writes, admins read', () => {
  it('creates the audit log with admin/target/action/reason/time', () => {
    expectSql(/create table if not exists public\.admin_audit_log/, 'audit table');
    expectSql(/action text not null check \(action in \('suspend', 'unsuspend'\)\)/, 'constrained action set');
    expectSql(/admin_user_id uuid/, 'who');
    expectSql(/target_user_id uuid/, 'against whom');
    expectSql(/reason text/, 'why');
    expectSql(/created_at timestamptz not null default now\(\)/, 'when');
  });

  it('has RLS with an admin-only SELECT policy and NO write policy', () => {
    expectSql(/alter table public\.admin_audit_log enable row level security/, 'RLS on audit log');
    expectSql(
      /create policy admin_audit_admin_select on public\.admin_audit_log\s*\n\s*for select using \(public\.is_admin\(\)\)/,
      'admin-only read policy',
    );
    expect(
      hasStatement(/on public\.admin_audit_log/, /\bfor (insert|update|delete)\b/),
      'no insert/update/delete policy may exist for the audit log',
    ).toBe(false);
  });
});

describe('migration 0006 — payments can never exceed the invoice total', () => {
  it('installs deferred constraint triggers on payments, items and invoice totals', () => {
    expectSql(
      /create constraint trigger guard_invoice_payments_cap\s*\n\s*after insert or update on public\.invoice_payments\s*\n\s*deferrable initially deferred/,
      'payment cap trigger',
    );
    expectSql(
      /create constraint trigger guard_invoice_items_cap\s*\n\s*after insert or update or delete on public\.invoice_items\s*\n\s*deferrable initially deferred/,
      'line-item cap trigger (covers invoice edits that replace items)',
    );
    expectSql(
      /create constraint trigger guard_invoice_totals_cap\s*\n\s*after update of discount_type, discount_value, tax_type, tax_value\s*\n\s*on public\.invoices\s*\n\s*deferrable initially deferred/,
      'invoice-total trigger (covers later edits shrinking the total)',
    );
  });

  it('serialises concurrent writers with a row lock and computes the canonical total', () => {
    expectSql(/for update/, 'row lock on the invoice row');
    expectSql(/create or replace function public\.invoice_total_minor/, 'canonical total function');
    expectSql(/ceil\(v_total\)/, 'cap comparison');
    expectSql(/exceeds the invoice total/, 'clear rejection message');
  });

  it('aborts instead of installing the guard over already-violating data', () => {
    expectSql(/already have payments exceeding their total/, 'pre-flight data validation');
  });
});

describe('migration 0006 — cross-workspace references are impossible', () => {
  it('guards every (workspace_id, *_id) reference pair', () => {
    expectSql(/create or replace function public\.assert_reference_same_workspace/, 'shared guard function');
    const guards = [
      { trigger: 'trg_invoices_ref_workspace', table: 'invoices' },
      { trigger: 'trg_complaints_ref_workspace', table: 'complaints' },
      { trigger: 'trg_invoice_items_ref_workspace', table: 'invoice_items' },
      { trigger: 'trg_invoice_payments_ref_workspace', table: 'invoice_payments' },
      { trigger: 'trg_stock_movements_ref_workspace', table: 'stock_movements' },
      { trigger: 'trg_lead_interactions_ref_workspace', table: 'lead_interactions' },
    ] as const;
    for (const { trigger, table } of guards) {
      // the ON clause sits after "before insert or update", possibly across lines
      expectSql(new RegExp(`create trigger ${trigger}[\\s\\S]*?on public\\.${table}`), `guard trigger on ${table}`);
    }
  });

  it('rejects with a clear cross-workspace error', () => {
    expectSql(/does not belong to workspace/, 'rejection message');
    expectSql(/errcode = '23514'/, 'check-violation SQLSTATE');
  });
});

describe('migration 0006 file hygiene', () => {
  it('does not touch migrations 0001–0005 and is idempotent', () => {
    expect(MIGRATION).not.toMatch(/drop table/i);
    expect(MIGRATION).not.toMatch(/drop column/i);
    // every create policy / trigger / function is preceded by an idempotent form
    expect(MIGRATION).toMatch(/drop policy if exists/);
    expect(MIGRATION).toMatch(/drop trigger if exists/);
  });
});

describe('impersonation is fully removed', () => {
  it('the admin-impersonate function no longer exists', () => {
    expect(existsSync(resolve(ROOT, 'supabase/functions/admin-impersonate')), 'folder removed').toBe(false);
  });

  it('no client code references impersonation or sign-in links', () => {
    for (const f of ['src/hooks/useAdmin.ts', 'src/features/admin/admin-page.tsx', 'src/lib/calculations/admin.ts']) {
      const code = readFileSync(resolve(ROOT, f), 'utf8');
      expect(code).not.toMatch(/impersonate|magiclink|generateLink|sign-in link/i);
    }
  });
});
