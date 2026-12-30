import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Static enforcement checks for migration 0007 (product-linked invoice lines
 * + the 'sale' movement reason). The behavioral guarantees run against a real
 * PostgreSQL in scripts/pg_test_rig.py; these tests pin the statements so a
 * later edit cannot silently drop the database-level guard.
 */

const ROOT = process.cwd();
const MIGRATION = readFileSync(resolve(ROOT, 'supabase/migrations/0007_invoice_product_stock.sql'), 'utf8');

describe('migration 0007 — product-linked invoice lines', () => {
  it('adds a nullable product_id to invoice_items (custom lines stay allowed)', () => {
    expect(MIGRATION).toMatch(/alter table public\.invoice_items\s*\n\s*add column if not exists product_id uuid references public\.products\(id\) on delete set null/);
  });

  it('guards the workspace: product_id must belong to the item workspace', () => {
    expect(MIGRATION).toMatch(/create or replace function public\.assert_invoice_item_product_workspace/);
    expect(MIGRATION).toMatch(/create trigger trg_invoice_items_product_workspace\s*\n\s*before insert or update on public\.invoice_items\s*\n\s*for each row execute function public\.assert_invoice_item_product_workspace\(\)/);
    expect(MIGRATION).toMatch(/does not belong to workspace/);
    expect(MIGRATION).toMatch(/errcode = '23514'/);
  });

  it('stock movements accept the sale reason (and keep all previous ones)', () => {
    expect(MIGRATION).toMatch(/check \(reason in \('initial','stock_in','stock_out','adjustment','wastage','return','sale'\)\)/);
  });

  it('is safe for existing data and idempotent', () => {
    expect(MIGRATION).toMatch(/add column if not exists/);
    expect(MIGRATION).toMatch(/drop trigger if exists/);
    expect(MIGRATION).toMatch(/drop constraint if exists/);
    expect(MIGRATION).not.toMatch(/drop table|drop column/i);
  });
});
