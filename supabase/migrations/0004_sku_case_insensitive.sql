-- ============================================================================
-- Floww — migration 0004: SKU uniqueness becomes case-insensitive
--
-- Aligns the database with the app: the data clients check SKUs
-- case-insensitively (so "NKT-001" and "nkt-001" are the same SKU), but the
-- unique constraint from 0001_init.sql was case-sensitive, so the two rules
-- could disagree. This unique index on lower(sku) makes the database enforce
-- exactly what the app promises.
--
-- NOTE: if an existing workspace already has SKUs that differ only by case,
-- index creation fails — resolve those duplicates first, then re-run.
-- ============================================================================

create unique index if not exists uniq_products_workspace_sku_lower
  on public.products (workspace_id, lower(sku));
