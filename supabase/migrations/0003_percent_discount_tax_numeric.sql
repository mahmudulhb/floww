-- ============================================================================
-- Floww — migration 0003: percent discount/tax values become numeric
--
-- Fixes a type bug in 0001_init.sql: discount_value and tax_value were bigint,
-- so a fractional percentage (e.g. 7.5% VAT — a real Bangladeshi VAT rate) was
-- silently rounded to a whole percent on save. That made stored totals disagree
-- with the live form preview and with demo mode (which keeps the exact value),
-- and broke the seeded "paid in full" example (seed.sql computes payments with
-- the exact 7.5%).
--
-- Money amounts stay integer minor units (bigint) — only percent-point values
-- become numeric. Safe to run on a database with data: bigint → numeric is a
-- lossless cast, and the existing >= 0 checks keep working.
-- ============================================================================

alter table public.invoices alter column discount_value type numeric;
alter table public.invoices alter column tax_value type numeric;
