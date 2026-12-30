-- ============================================================================
-- Floww — demo seed for Supabase mode
--
-- Run this AFTER signing up once in the app (so an auth user exists).
-- It creates the "Nokshi Craft House" sample workspace, makes the most recent
-- signed-up user its owner, and inserts internally-consistent sample data.
--
-- Usage (Supabase Studio → SQL Editor, or psql):
--   * Sign up in the running app first (any email/password).
--   * Then run this whole file. Re-running is idempotent-ish: it creates a NEW
--     workspace each time and only seeds empty tables of that new workspace.
--
-- Money values are integer minor units (poisha). Invoice totals here were
-- computed with the same pure functions the app uses, so balances match.
-- ============================================================================

do $$
declare
  v_owner uuid;
  v_ws uuid;
  v_c1 uuid; v_c2 uuid; v_c3 uuid; v_c4 uuid; v_c5 uuid; v_c6 uuid;
  v_i1 uuid; v_i2 uuid; v_i3 uuid; v_i4 uuid; v_i5 uuid; v_i6 uuid; v_i7 uuid; v_i8 uuid;
  v_total bigint;
  v_today date := current_date;
  v_count integer;
begin
  -- The most recently signed-up user becomes the workspace owner.
  select id into v_owner from auth.users order by created_at desc limit 1;
  if v_owner is null then
    raise notice 'No auth user found. Sign up in the app first, then re-run seed.sql.';
    return;
  end if;

  create extension if not exists pgcrypto;

  insert into public.workspaces (name, currency) values ('Nokshi Craft House', 'BDT') returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role, name) values (v_ws, v_owner, 'owner', 'Owner');

  -- ------------------------------- customers --------------------------------
  insert into public.customers (id, workspace_id, name, phone, email, company, notes, created_at)
    values (gen_random_uuid(), v_ws, 'Rahima Begum', '01712-456789', 'rahima.begum@example.com', 'Rahima''s Home & Living', 'Repeat buyer — buys textiles in bulk every season.', now() - interval '110 days') returning id into v_c1;
  insert into public.customers (id, workspace_id, name, phone, email, company, notes, created_at)
    values (gen_random_uuid(), v_ws, 'Tanvir Ahmed', '01819-223344', 'tanvir@tanvirinteriors.example', 'Tanvir Interiors', 'Interior design studio, orders for client projects.', now() - interval '95 days') returning id into v_c2;
  insert into public.customers (id, workspace_id, name, phone, email, created_at)
    values (gen_random_uuid(), v_ws, 'Nadia Islam', '01615-889900', 'nadia.islam@example.com', now() - interval '70 days') returning id into v_c3;
  insert into public.customers (id, workspace_id, name, phone, email, company, notes, created_at)
    values (gen_random_uuid(), v_ws, 'Sabuj Chandra Das', '01922-445566', 'sabuj.das@example.com', 'Das Handicrafts', 'Wholesale reseller in Chattogram.', now() - interval '60 days') returning id into v_c4;
  insert into public.customers (id, workspace_id, name, phone, email, company, created_at)
    values (gen_random_uuid(), v_ws, 'Farhan Kabir', '01777-123456', 'farhan.kabir@example.com', 'Kabir Lifestyle Store', now() - interval '45 days') returning id into v_c5;
  insert into public.customers (id, workspace_id, name, phone, email, created_at)
    values (gen_random_uuid(), v_ws, 'Ayesha Siddiqua', '01533-987654', 'ayesha.s@example.com', now() - interval '30 days') returning id into v_c6;

  -- -------------------------------- products --------------------------------
  insert into public.products (workspace_id, name, sku, category, current_stock, reorder_level, unit_cost, selling_price, unit_label, created_at) values
    (v_ws, 'Nakshi Kantha Throw', 'NKT-001', 'Textiles', 42, 15, 85000, 145000, 'pcs', now() - interval '100 days'),
    (v_ws, 'Jute Table Runner', 'JTR-014', 'Tableware', 8, 10, 22000, 48000, 'pcs', now() - interval '100 days'),
    (v_ws, 'Terracotta Planter Set', 'TPS-102', 'Decor', 0, 12, 35000, 78000, 'set', now() - interval '100 days'),
    (v_ws, 'Shital Pati Floor Mat', 'SPM-020', 'Textiles', 25, 10, 64000, 125000, 'pcs', now() - interval '100 days'),
    (v_ws, 'Brass Candle Stand Pair', 'BCS-031', 'Metalware', 5, 8, 110000, 210000, 'pair', now() - interval '100 days'),
    (v_ws, 'Wooden Serving Bowl', 'WSB-045', 'Kitchen', 60, 20, 18000, 42000, 'pcs', now() - interval '100 days'),
    (v_ws, 'Block-print Cushion Cover', 'BCC-052', 'Textiles', 90, 30, 15000, 35000, 'pcs', now() - interval '100 days'),
    (v_ws, 'Kansa Dinner Plate', 'KDP-063', 'Kitchen', 3, 10, 52000, 99000, 'pcs', now() - interval '100 days'),
    (v_ws, 'Dhakai Muslin Scarf', 'DMS-077', 'Apparel', 18, 10, 90000, 180000, 'pcs', now() - interval '100 days'),
    (v_ws, 'Coconut Shell Lamp', 'CSL-081', 'Decor', 0, 6, 78000, 160000, 'pcs', now() - interval '100 days');

  -- Opening stock movements (delta chosen so current levels match after later adjustments)
  insert into public.stock_movements (workspace_id, product_id, delta, reason, note, created_at)
  select p.workspace_id, p.id,
         case p.sku when 'JTR-014' then 38 when 'WSB-045' then 36 else p.current_stock end,
         'initial', 'Opening stock', now() - interval '100 days'
  from public.products p where p.workspace_id = v_ws;
  insert into public.stock_movements (workspace_id, product_id, delta, reason, note, created_at)
  select p.workspace_id, p.id, -30, 'stock_out', 'Wholesale order for Das Handicrafts.', now() - interval '3 days'
  from public.products p where p.workspace_id = v_ws and p.sku = 'JTR-014';
  insert into public.stock_movements (workspace_id, product_id, delta, reason, note, created_at)
  select p.workspace_id, p.id, 24, 'stock_in', 'New batch from Tangail workshop.', now() - interval '5 days'
  from public.products p where p.workspace_id = v_ws and p.sku = 'WSB-045';

  -- -------------------------------- invoices --------------------------------
  insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at, created_at)
    values (gen_random_uuid(), v_ws, 'INV-' || to_char(v_today, 'YYYY') || '-001', v_c1, v_today - 45, v_today - 30, 'sent', now() - interval '45 days', now() - interval '45 days') returning id into v_i1;
  insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at, discount_type, discount_value, created_at)
    values (gen_random_uuid(), v_ws, 'INV-' || to_char(v_today, 'YYYY') || '-002', v_c2, v_today - 40, v_today - 25, 'sent', now() - interval '40 days', 'percent', 5, now() - interval '40 days') returning id into v_i2;
  insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at, created_at)
    values (gen_random_uuid(), v_ws, 'INV-' || to_char(v_today, 'YYYY') || '-003', v_c3, v_today - 20, v_today - 5, 'sent', now() - interval '20 days', now() - interval '20 days') returning id into v_i3;
  insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at, created_at)
    values (gen_random_uuid(), v_ws, 'INV-' || to_char(v_today, 'YYYY') || '-004', v_c4, v_today - 12, v_today + 3, 'sent', now() - interval '12 days', now() - interval '12 days') returning id into v_i4;
  insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at, tax_type, tax_value, tax_label, created_at)
    values (gen_random_uuid(), v_ws, 'INV-' || to_char(v_today, 'YYYY') || '-005', v_c5, v_today - 9, v_today + 21, 'sent', now() - interval '9 days', 'percent', 7.5, 'VAT', now() - interval '9 days') returning id into v_i5;
  insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at, created_at)
    values (gen_random_uuid(), v_ws, 'INV-' || to_char(v_today, 'YYYY') || '-006', v_c6, v_today - 7, v_today + 14, 'sent', now() - interval '7 days', now() - interval '7 days') returning id into v_i6;
  insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, sent_at, created_at)
    values (gen_random_uuid(), v_ws, 'INV-' || to_char(v_today, 'YYYY') || '-007', v_c1, v_today - 2, v_today + 28, 'sent', now() - interval '2 days', now() - interval '2 days') returning id into v_i7;
  insert into public.invoices (id, workspace_id, number, customer_id, issue_date, due_date, base_status, created_at)
    values (gen_random_uuid(), v_ws, 'INV-' || to_char(v_today, 'YYYY') || '-008', v_c2, v_today - 1, v_today + 30, 'draft', now() - interval '1 day') returning id into v_i8;

  -- Line items (unit prices are the products' selling prices in minor units)
  insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price) values
    (v_ws, v_i1, 'Block-print Cushion Cover (BCC-052)', 20, 35000),
    (v_ws, v_i1, 'Wooden Serving Bowl (WSB-045)', 10, 42000),
    (v_ws, v_i2, 'Nakshi Kantha Throw (NKT-001)', 15, 145000),
    (v_ws, v_i2, 'Shital Pati Floor Mat (SPM-020)', 5, 125000),
    (v_ws, v_i3, 'Dhakai Muslin Scarf (DMS-077)', 2, 180000),
    (v_ws, v_i3, 'Jute Table Runner (JTR-014)', 4, 48000),
    (v_ws, v_i4, 'Brass Candle Stand Pair (BCS-031)', 3, 210000),
    (v_ws, v_i4, 'Coconut Shell Lamp (CSL-081)', 2, 160000),
    (v_ws, v_i5, 'Block-print Cushion Cover (BCC-052)', 30, 35000),
    (v_ws, v_i6, 'Jute Table Runner (JTR-014)', 6, 48000),
    (v_ws, v_i6, 'Kansa Dinner Plate (KDP-063)', 2, 99000),
    (v_ws, v_i7, 'Nakshi Kantha Throw (NKT-001)', 6, 145000),
    (v_ws, v_i8, 'Dhakai Muslin Scarf (DMS-077)', 4, 180000);

  -- Payments computed from the same formula the app uses:
  -- total = subtotal − discount + tax
  select sum(quantity * unit_price) into v_total from public.invoice_items where invoice_id = v_i1;
  insert into public.invoice_payments (workspace_id, invoice_id, amount, paid_at, method, note, created_at)
    values (v_ws, v_i1, v_total, v_today - 38, 'bank_transfer', 'Full payment received.', now() - interval '38 days');

  select round(sum(quantity * unit_price) * 0.95 * 0.45) into v_total from public.invoice_items where invoice_id = v_i2;
  insert into public.invoice_payments (workspace_id, invoice_id, amount, paid_at, method, note, created_at)
    values (v_ws, v_i2, v_total, v_today - 33, 'cash', 'Advance payment on delivery of first batch.', now() - interval '33 days');

  select round(sum(quantity * unit_price) * 1.075) into v_total from public.invoice_items where invoice_id = v_i5;
  insert into public.invoice_payments (workspace_id, invoice_id, amount, paid_at, method, note, created_at)
    values (v_ws, v_i5, v_total, v_today - 2, 'mobile_payment', 'bKash merchant payment.', now() - interval '2 days');

  select round(sum(quantity * unit_price)) into v_total from public.invoice_items where invoice_id = v_i6;
  insert into public.invoice_payments (workspace_id, invoice_id, amount, paid_at, method, note, created_at)
    values (v_ws, v_i6, least(25000, v_total - 1), v_today - 1, 'cash', 'Part payment, rest promised next week.', now() - interval '1 day');

  -- --------------------------------- leads ----------------------------------
  insert into public.leads (workspace_id, name, business, contact_detail, source, potential_value, stage, next_follow_up_date, last_contacted_at, notes, created_at) values
    (v_ws, 'Shakil Hossain', 'Shakil Events', '01712-999888', 'facebook', 2500000, 'new', v_today - 2, null, 'Wants 60 gift hampers for a corporate event in January.', now() - interval '18 days'),
    (v_ws, 'Mita Rahman', null, '01522-334455', 'referral', 1200000, 'contacted', v_today, now() - interval '7 days', 'Referred by Rahima Begum. Interested in wedding return-gift sets.', now() - interval '12 days'),
    (v_ws, 'Imran Chowdhury', 'Chowdhury Gifts', '01811-555999', 'website', 3500000, 'qualified', v_today + 3, now() - interval '4 days', 'Requested the full catalogue and wholesale price list.', now() - interval '22 days'),
    (v_ws, 'Priya Saha', null, '01733-220011', 'walk_in', 800000, 'new', null, null, 'Visited the store, took a card. Curious about custom kantha.', now() - interval '5 days'),
    (v_ws, 'Rafiqul Islam', 'Rafiq Traders', '01911-667788', 'referral', 6000000, 'proposal', v_today + 1, now() - interval '3 days', 'Sent a wholesale proposal for 300 jute runners + cushion covers.', now() - interval '30 days'),
    (v_ws, 'Nusrat Jahan', null, '01677-889911', 'other', 1500000, 'won', null, now() - interval '5 days', 'Confirmed first order via Instagram DM. Paid advance.', now() - interval '35 days'),
    (v_ws, 'Kamal Uddin', 'Kamal Store', '01799-112233', 'facebook', 2200000, 'lost', null, now() - interval '12 days', 'Went with a cheaper supplier. Check back before Eid.', now() - interval '40 days');

  insert into public.lead_interactions (workspace_id, lead_id, type, note, next_follow_up_date, created_at)
  select l.workspace_id, l.id, v.type, v.note, nullif(v.next_follow_up_date, '')::date, v.created_at
  from (values
    ('Shakil Hossain', 'message', 'Sent the gift-hamper catalogue and indicative price list on Messenger.', (v_today - 2)::text, now() - interval '18 days'),
    ('Mita Rahman', 'call', 'First call. She wants 100 return-gift sets under ৳1,200 each.', v_today::text, now() - interval '7 days'),
    ('Imran Chowdhury', 'email', 'Emailed catalogue + wholesale price list.', (v_today + 3)::text, now() - interval '4 days'),
    ('Rafiqul Islam', 'meeting', 'Presented wholesale proposal at his store in Gazipur.', (v_today + 1)::text, now() - interval '3 days'),
    ('Nusrat Jahan', 'call', 'Order confirmed — 40 muslin scarves, advance received.', null, now() - interval '5 days'),
    ('Kamal Uddin', 'call', 'He chose another supplier on price. Follow up before Eid season.', null, now() - interval '12 days')
  ) as v(lead_name, type, note, next_follow_up_date, created_at)
  join public.leads l on l.workspace_id = v_ws and l.name = v.lead_name;

  -- ------------------------------- complaints --------------------------------
  insert into public.complaints (workspace_id, customer_id, customer_name, message, category, priority, status, flagged, matched_rules, assigned_to, created_at) values
    (v_ws, v_c3, 'Nadia Islam', 'I paid three days ago but my order still has not arrived. This is really frustrating.', 'delivery', 'high', 'new', true, '["\"not arrived\" matched Delivery / shipping language","\"three days\" escalated priority"]'::jsonb, null, now() - interval '1 day'),
    (v_ws, v_c1, 'Rahima Begum', 'The two block-print cushion covers I received are torn and the print is smudged. Very poor quality compared to the last batch.', 'product_quality', 'normal', 'in_progress', true, '["\"torn\" matched Product quality language","\"poor quality\" matched Product quality language"]'::jsonb, 'Nusrat (floor)', now() - interval '3 days'),
    (v_ws, v_c5, 'Farhan Kabir', 'I sent the bKash payment last week but you still have not confirmed my order or sent a receipt.', 'payment_refund', 'high', 'waiting_customer', true, '["\"bkash\" matched Payment / refund language","\"receipt\" matched Payment / refund language"]'::jsonb, null, now() - interval '4 days'),
    (v_ws, v_c6, 'Ayesha Siddiqua', 'The parcel was delivered to the wrong address and nobody is responding on the phone. Please help urgently.', 'delivery', 'urgent', 'new', true, '["\"delivered\" matched Delivery / shipping language","\"wrong address\" matched Delivery / shipping language","\"urgent\" escalated priority"]'::jsonb, null, now()),
    (v_ws, v_c4, 'Sabuj Chandra Das', 'Loved the new jute runners! Do you plan to add larger sizes for café tables?', 'other', 'low', 'new', false, '[]'::jsonb, null, now() - interval '6 days'),
    (v_ws, v_c2, 'Tanvir Ahmed', 'One kansa dinner plate arrived cracked — I need a replacement or a refund please.', 'product_quality', 'normal', 'resolved', true, '["\"cracked\" matched Product quality language","\"refund\" matched Payment / refund language"]'::jsonb, null, now() - interval '10 days'),
    (v_ws, null, 'Shakil Hossain', 'Called twice last week about the bulk order and got no reply. This is disappointing service.', 'service', 'normal', 'new', true, '["\"no reply\" matched Service / response language"]'::jsonb, null, now() - interval '2 days');

  update public.complaints set
    status = 'resolved',
    resolution_note = 'Replacement plate dispatched with next courier run; cracked plate return logged.',
    reply_draft = 'Dear Tanvir,' || chr(10) || chr(10) || 'We are truly sorry the dinner plate arrived cracked. A replacement has been dispatched and will reach you within two days. No return cost is needed — our courier will collect the damaged plate when delivering the replacement.' || chr(10) || chr(10) || '— Nokshi Craft House'
  where workspace_id = v_ws and customer_name = 'Tanvir Ahmed';

  -- ----------------------------- pricing scenarios ----------------------------
  insert into public.pricing_scenarios (workspace_id, name, product_name, unit_variable_cost, fixed_costs, target_margin_pct, planned_volume, created_at) values
    (v_ws, 'Jute runner — online price', 'Jute Table Runner (online)', 22000, 1200000, 30, 200, now() - interval '20 days'),
    (v_ws, 'Cushion cover — wholesale', 'Block-print Cushion Cover (wholesale)', 15000, 2500000, 25, 500, now() - interval '14 days'),
    (v_ws, 'Planter — festive season price', 'Terracotta Planter Set (festive)', 35000, 800000, 40, 120, now() - interval '6 days');

  -- ------------------------------ activity logs -------------------------------
  insert into public.activity_logs (workspace_id, actor, action, entity_type, summary, created_at) values
    (v_ws, 'Owner', 'invoice.created', 'invoice', 'Invoice ' || 'INV-' || to_char(v_today, 'YYYY') || '-003 created for Nadia Islam', now() - interval '20 days'),
    (v_ws, 'Owner', 'payment.recorded', 'payment', 'Payment recorded for INV-' || to_char(v_today, 'YYYY') || '-001 (paid in full)', now() - interval '38 days'),
    (v_ws, 'Owner', 'stock.adjusted', 'stock', 'Stock out: 30 pcs Jute Table Runner (wholesale order)', now() - interval '3 days'),
    (v_ws, 'Owner', 'stock.adjusted', 'stock', 'Stock in: 24 pcs Wooden Serving Bowl (new batch)', now() - interval '5 days'),
    (v_ws, 'Owner', 'lead.stage_changed', 'lead', 'Lead Nusrat Jahan moved to Deal completed', now() - interval '5 days'),
    (v_ws, 'Owner', 'complaint.created', 'complaint', 'Complaint from Nadia Islam (Delivery)', now() - interval '1 day'),
    (v_ws, 'Owner', 'complaint.resolved', 'complaint', 'Complaint from Tanvir Ahmed resolved', now() - interval '8 days'),
    (v_ws, 'Owner', 'pricing.saved', 'pricing', 'Pricing scenario saved: Jute runner — online price', now() - interval '20 days');

  raise notice 'Seed complete for workspace %', v_ws;
end;
$$;
