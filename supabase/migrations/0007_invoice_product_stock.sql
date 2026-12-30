-- ============================================================================
-- Floww — migration 0007: product-linked invoice lines + sale stock deduction
--
-- Closes the documented limitation "invoice line items do not decrement stock".
-- From now on:
--   * invoice_items optionally references a product (product_id) — the invoice
--     form offers a product picker that pre-fills name and selling price;
--   * when an invoice is SENT (created as sent, draft→sent, or edited while
--     sent), the app records one immutable stock_movements row per product
--     line with reason 'sale' and adjusts products.current_stock;
--   * deleting an invoice line that referenced a product (edit of a sent
--     invoice) restores the quantity with a compensating 'sale' movement.
--   * "Custom" free-text lines stay allowed — product_id is nullable.
--
-- DATABASE-level guarantees added here:
--   * product_id must belong to the SAME workspace as the invoice item
--     (same pattern as migration 0006's reference guards);
--   * stock movements accept the new 'sale' reason.
--
-- Safe to run on a database with data: the new column is nullable and every
-- existing row keeps product_id = null (behaves exactly as before).
-- Idempotent (safe to re-run). Order: after 0006.
-- ============================================================================

-- 1. The optional product link on invoice lines ------------------------------

alter table public.invoice_items
  add column if not exists product_id uuid references public.products(id) on delete set null;

create index if not exists idx_invoice_items_product
  on public.invoice_items(product_id);

-- 2. Same-workspace guard for the new reference ------------------------------
-- (A dedicated function: 0006's assert_reference_same_workspace maps one
-- parent column per table; invoice_items now carries TWO guarded references.)

create or replace function public.assert_invoice_item_product_workspace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bad boolean;
begin
  if new.product_id is null then
    return new;
  end if;

  select exists (
    select 1 from public.products p
    where p.id = new.product_id
      and p.workspace_id is distinct from new.workspace_id
  ) into v_bad;

  if v_bad then
    raise exception using errcode = '23514',
      message = format(
        'Invalid reference: product_id %s does not belong to workspace %s.',
        new.product_id, new.workspace_id
      );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_invoice_items_product_workspace on public.invoice_items;
create trigger trg_invoice_items_product_workspace
  before insert or update on public.invoice_items
  for each row execute function public.assert_invoice_item_product_workspace();

-- 3. Movements learn the 'sale' reason ---------------------------------------
-- (The app writes one 'sale' movement per deducted product line, so the
-- inventory trail stays complete and auditable.)

alter table public.stock_movements
  drop constraint if exists stock_movements_reason_check;

alter table public.stock_movements
  add constraint stock_movements_reason_check
  check (reason in ('initial','stock_in','stock_out','adjustment','wastage','return','sale'));
