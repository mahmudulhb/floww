# Floww — Grow in a Flow

**A calm business command center for small businesses.**

Floww answers one question in five seconds: *“What needs my attention today?”* — money to collect, stock to replenish, leads to contact, prices to review, and customer complaints to resolve. All five live in **one cohesive website** with one shared customer/product data model, one navigation system and one design language.

---

## 1. Project overview

| | |
|---|---|
| **Product** | Floww |
| **Slogan** | Grow in a Flow |
| **Core promise** | Know what needs attention. Take action before it becomes a problem. |
| **Target users** | Small business owners and small teams without dedicated software: retail shops, online/Facebook sellers, small distributors, service businesses, small product brands |
| **Personality** | Calm, clear, helpful, confident — modern SaaS quality, no fake AI claims, no decorative features that do nothing |

Every number shown in the app is **calculated from actual records** (invoices, payments, stock levels, follow-up dates, complaint statuses). Nothing on the dashboard is invented or hard-coded.

---

## 2. The five business problems

1. **Cash flow.** Small shops invoice on paper or in chat apps and lose track of who owes what. A single forgotten overdue invoice can wipe out a month’s margin — most small-business failures are cash-flow failures, not profit failures.
2. **Inventory.** Stock lives in the owner’s head. Products sell out silently, best-sellers go out of stock for weeks, and the owner notices only when a customer asks.
3. **Pricing.** Owners often price by copying competitors or guessing. Without knowing unit variable costs, fixed costs and the difference between *margin* and *markup*, they can sell profitably on paper and still lose money.
4. **Sales.** Interested buyers message once and disappear. Without a simple pipeline and follow-up reminders, warm leads are forgotten and ad spend is wasted.
5. **Customers.** Complaints arrive across Messenger, SMS and WhatsApp. There is no single inbox, so complaints go unanswered, escalate, and cost repeat business.

---

## 3. How Floww solves them

### Module 1 — Cash Flow (`/cash-flow`)
- Invoice list with number, customer, issue/due dates, total, paid, **amount due** and status: `Draft / Unpaid / Partially paid / Paid / Overdue`.
- **Overdue is derived, never typed**: an invoice is overdue when it has been sent, has a positive balance, and its due date is before today’s local date. A paid invoice can never be overdue.
- Create/edit invoices with multiple line items, percent or fixed discount, percent or fixed tax, notes; totals (subtotal − discount + tax) calculate live.
- **Line items can link to inventory products** — a picker pre-fills name and selling price and shows live stock; free-text "custom" lines stay allowed for services or one-offs.
- **Sending an invoice deducts stock automatically** — one immutable `Sale (invoice)` movement per product, so Inventory's trail shows exactly which invoice moved what. Editing a sent invoice applies only the net change (reducing a line returns stock), and a line that would push stock below zero is blocked unless the workspace allows negative stock. Drafts never touch stock.
- Record **full or partial payments** (amount, date, method, note) — payments can never exceed the remaining balance. Payment history is kept per invoice.
- Summary: total outstanding, total overdue, paid this month, draft count.
- Search/filter (customer, status, date ranges), sort (due date, amount, number), and **professional A4 invoice printing**: `Print` opens a full preview of a standalone document (letterhead, status badge, line items, totals, amount in words, payments) — the print output contains only the invoice, never the app.
- **Export CSV** — one click downloads the current filtered, sorted invoice list (number, customer, dates, status, total, paid, balance due) as an Excel-friendly UTF-8 file named `floww-invoices-<date>.csv`.
- Money is stored as **integer minor units** (poisha) — no floating-point money.

*Example:* the seed workspace ships with `INV-…-003` overdue by 5 days (৳5,520 due). Recording a ৳2,760 payment flips it to *Partially paid* instantly; recording the rest flips it to *Paid*.

### Module 2 — Inventory (`/inventory`)
- Products with SKU (unique per workspace), category, stock, reorder level, unit cost, selling price and unit label (pcs/kg/box…).
- Status derived from data: `In stock / Low stock (≤ reorder level) / Out of stock`.
- Summary: total products, low-stock count, out-of-stock count, **estimated stock value at cost**.
- A calm **Reorder list** with a suggested quantity — `max(reorder × 2 − current, reorder)` — clearly labelled as *editable guidance, not a purchase order*. No fake “order placed” claims.
- **Stock in / stock out** with reason (stock in, stock out, correction, wastage, customer return) and optional note. Every adjustment writes an immutable **movement record** (product, ±quantity, reason, timestamp, note). Stock-outs below zero are blocked unless the workspace explicitly allows negative stock in Settings.
- Search/filter by name/SKU/category/stock status; products are archived (not destroyed) with confirmation.
- **Movement history that stays workable as it grows** — newest first, filterable by reason, showing the latest 25 with a one-click “Show all N”.
- **Export CSV** — the current filtered product list (stock, reorder level, unit cost, selling price, value at cost) as `floww-products-<date>.csv`.

*Example:* “Jute Table Runner” starts at 8 pcs with reorder level 10 → flagged low with a suggested reorder of 12 pcs and one click to record stock in.

### Module 3 — Pricing (`/pricing`)
- A **working calculator** (not a static explainer): product name, unit variable cost, fixed costs for a period, target **margin** %, optional planned sales volume.
- Uses **margin, not markup** and labels the difference in the UI:
  - `Suggested price = unit variable cost / (1 − margin)`
  - `Contribution per unit = price − variable cost`
  - `Break-even units = ceil(fixed costs / contribution)`
  - `Break-even revenue = units × price`
  - `Profit at planned volume = contribution × volume − fixed costs`
- Plain-language explanation, e.g. *“To cover ৳12,000 in fixed costs, you need to sell at least 60 units at ৳500 each.”*
- Validation: margin must be 0–99.99% (≥100% is rejected); when contribution ≤ 0 break-even is not computed and the reason is shown.
- Instant **margin comparison strip** (20% / 30% / 40%) and live updates on every keystroke.
- **Save scenarios** (name + inputs + outputs + dates); open, edit, duplicate and delete them.
- **Copy quote for customer** — turns the suggested price (plus optional planned volume) into a ready-to-send quotation text with 15-day validity. Internal inputs — unit cost, fixed costs, margin, break-even — never appear in the customer-facing quote.

*Example:* cost ৳300 at 40% margin → ৳500 price; ৳12,000 fixed costs → 60 units break-even; at 100 planned units → ৳8,000 profit.

### Module 4 — Sales / Leads (`/sales`)
- Lead list with name, business, contact, source (Facebook / Website / Referral / Walk-in / Other), potential value, stage (`Prospecting → Contact Made → Qualified → Proposal Sent → Deal completed / Deal abandoned` — business-level naming; each option explains itself on hover), next follow-up date, last contacted.
- **Follow-up logic**: a lead needs attention when it is *not* Deal completed/Deal abandoned and its next follow-up is today or earlier. Overdue and due-today are shown distinctly; leads with no date read “No follow-up scheduled” with a one-click “Schedule +3 days”.
- Stage changes are inline; mark a deal completed/abandoned with one click. Completed and abandoned leads are excluded from all follow-up alerts.
- **Pipeline board view** — toggle List ⇄ Board to see the filtered leads grouped into stage columns (Prospecting → … → Deal completed / Deal abandoned), each with a count and summed potential value. Quick card actions: move to the next stage, mark completed/abandoned; clicking a card opens the lead detail.
- **Interaction timeline** on the lead detail: log call / message / meeting / email / other with a note and optional next follow-up date; logging updates `last contacted`.
- **Export CSV** — the current filtered lead list (contact, source, potential value, stage, follow-up dates, notes) as `floww-leads-<date>.csv`, ready for spreadsheets or a WhatsApp broadcast list.
- Summary: active leads, due today, overdue, won count and won value (from records).

*Example:* seed lead “Shakil Hossain” has a follow-up overdue by 2 days → appears on the dashboard, in the notification bell, and at the top of the Sales page.

### Module 5 — Customer Care (`/customers`)
- **Inbox** of feedback/complaints: customer, message, received time, detected category (Delivery / Product quality / Payment-refund / Service / Other), priority (Low / Normal / High / Urgent), status (New / In progress / Waiting for customer / Resolved), assignee.
- **Transparent, rule-based complaint detection**: paste the customer’s own words and Floww shows a live suggestion (likely complaint or not, category, priority) with a **“Why flagged?”** panel listing the exact matched keyword rules. Every suggestion is editable — the classifier is a first pass, never a verdict.
- **Reply drafting** with three tones (Friendly / Professional / Apologetic) and an optional “what we will do” resolution line. Drafts acknowledge, apologise, avoid invented promises (no “will arrive tomorrow”), and ask for order/payment references when needed. The result is an **editable textarea** with Copy / Save draft / Mark in-progress / Mark resolved.
- **Resolution note (internal)** — an editable record of what was actually done, saved with the complaint and shown in the customer history; it is never merged into the customer reply. “Mark resolved” saves the current note in the same step.
- **Nothing is ever sent automatically.** Floww never claims a reply was sent — you copy it into your own channel.
- **Customer history**: when linked to a known customer, their invoices (with status and remaining balance) and previous complaints are shown. The customer detail adds a credit-control strip: **total billed, paid to date, outstanding and overdue amounts, last purchase date**. Customers are a shared directory used by invoices and complaints, with duplicate phone/email warnings.
- A **Customers tab** holds the shared directory (contact details, invoice counts, outstanding balance, feedback history).

*Example:* “I paid three days ago but my order still has not arrived.” → flagged Delivery / High priority, with matched rules shown, and an apologetic draft that asks for the order number.

### Settings & auth (`/settings`, `/auth`)
Settings holds workspace preferences (name, currency, negative-stock policy), an **Account card** (who is signed in; in demo mode: an amber demo notice and a **Reset demo data** action), **Notification preferences** (mute any of the four areas — Money, Stock, Sales, Customers — from every notification surface), a **keyboard shortcut reference**, and an **About panel** linking to all five modules. The auth page is deliberately minimal: one centered card (logo, heading, email + password, one button) with a "Checking your session…" state while a stored session is restored, inline error banners, a **"Forgot password?" flow** (reset email → one-time link → `/auth/reset` set-new-password page), a sign-out escape hatch on the create-workspace step, and a **"Just looking? Explore the demo workspace"** link under the form for account-free access.

### Public legal pages (`/terms`, `/privacy`)
Terms of Use and Privacy Policy are standalone public pages, linked from the sign-up card (and the auth footer) so every user can read them **before** creating an account. They state plainly what is prohibited (illegal activity, fraud, abuse, attempts to bypass security), what administrators can see (account metadata — never business records; impersonation is not a feature), when accounts are suspended (rule-breaking, always with a recorded reason and an appeal path), and a report email. The contact addresses are **placeholders on the reserved `.example` domain** (`report-abuse@floww.example`, `privacy@floww.example`) — replace them in `src/lib/config.ts` before launch.

### Demo mode (judges/reviewers — no account needed)
One click on **Try the demo** (landing hero, landing header, the auth page's "Just looking?" link, or the "backend not configured" screen) opens a fully working sample workspace in the browser — **no email, no password, no backend**:

- The complete `DemoDataClient` (same `DataClient` interface as Supabase) with the internally-consistent **Nokshi Craft House** seed — invoices, payments, stock, leads, complaints, activity.
- Purely client-side: nothing is sent to any server, no Supabase account or key is involved, and it works even when the app is built without env vars.
- Edits persist in `localStorage`; **Settings → Account → Reset demo data** restores the seed.
- The session lives in `sessionStorage` (survives reloads, ends with the tab). Sign out leaves the demo and returns to the sign-in screen.
- **Honest labelling everywhere**: an amber **DEMO** badge in the sidebar, a demo notice + amber chip in Settings, and demo mode never exposes a Supabase user (the admin panel is unreachable in demo).

### Public landing page (`/`)
A minimal, calm first screen for visitors who do not have an account yet: a **full-screen hero** ("Know what needs your attention" + the Floww promise) with a **minimal background animation** — two slow-drifting soft color washes behind the radially-faded vertical hairline grid (CSS-only, GPU-cheap, and disabled entirely for `prefers-reduced-motion` users), plus a one-time staggered rise-in of the hero content. A second **full-screen section** shows the five modules at a glance with one-line explanations and the honest-by-design note. Three ways in: **Get started** (deep-links to `/auth?mode=signup`), **Sign in**, and **Try the demo** (see Demo mode above — the header carries a compact **Demo** button too). Returning users never see it: while the stored session restores they get the branded splash, and a signed-in user is redirected straight to `/app` (or to workspace onboarding if they still need to name one). Signed out, the same URL stays on the landing page instead of bouncing to the sign-in form.

### The command center (`/app`)
Five clickable summary cards (outstanding, overdue, stock to reorder, leads to contact, open complaints) that deep-link into filtered module views — with a live split for leads (overdue vs due today) and whole-taka stat values so money is never truncated; four **quick actions** (new invoice, restock, new lead, reply inbox); a **prioritized Attention required list** (overdue invoices → out-of-stock → low stock → follow-ups → high/urgent complaints) with kind badges (Overdue / Out of stock / Low stock / Follow-up / Complaint) and a direct action per row; an **Invoiced vs collected chart** (from dated records only — an honest empty state when there is not enough data) with this-month chips (invoiced, collected, collection rate); invoice status breakdown, inventory health, latest invoices and a **recent activity feed** with per-type icons (invoice created/paid, stock adjusted, lead stage changed, interaction logged, complaint created/resolved, scenario saved).

The **sidebar carries live alert badges** per section — overdue invoices on Cash Flow, low/out-of-stock on Inventory, due follow-ups on Sales, open complaints on Customer Care, and the live notification total on Notifications — derived from the same pure functions as the dashboard and notification bell, so every surface agrees.

### Global search & notifications
`Ctrl/⌘+K` opens grouped search across customers, invoices, products, leads and complaints with keyboard navigation, **quick-jump links to every module** while the query is empty, and a result-count/hint footer. The bell shows the live attention count derived from records with per-kind icons — no fake notifications.

### Notification center (`/notifications`)
The full, manageable list behind the bell (sidebar entry or `G` then `N`): filter tabs per area (All / Money / Stock / Sales / Customers) with live counts, a **Critical — act today** section (overdue invoices, stock-outs) above **Needs attention** (low stock, follow-ups, urgent complaints), per-item **snooze menu** (until tomorrow / 3 days / a week, undoable), per-item **Done** (dismiss until the record changes — a new payment, restock, follow-up or resolution re-alerts because the state is new), a **Snooze all** bulk action, and collapsible **Snoozed** and **Done** managers with per-item restore and restore-all. Muted areas (Settings) show a notice here and are excluded from the bell, badges and this page. Everything derives from the same engine as the bell and the Overview card, so the surfaces can never disagree.

### Professional invoice printing
The invoice panel's **Print** opens an **A4 print preview** of a standalone invoice document — letterhead with the business name, a status badge (e.g. OVERDUE · 25 DAYS LATE, PAID), billed-to block, issue/due dates, a numbered line-items table, totals with discount/tax, **the total amount in words** (South Asian lakh/crore wording for BDT/INR, international for USD/EUR/GBP, minor units included), payment history and a thank-you footer. Printing (or **Save as PDF**) outputs only the document — the app never prints around it.
- **Inventory** — **Stock flow, last 7 days** (units and cost value in/out, wastage) and **Stock value by category** proportion bars; both click through to the filtered product table.
- **Sales** — stat cards with icons, loading states and click-to-filter, plus a **Follow-up focus strip** listing the three most urgent leads (overdue first, then due today).
- **Pricing** — quick margin presets (20/30/40/50%) and a **margin comparison** with relative price bars that highlight the currently chosen margin.
- **Customer Care** — stat cards with icons, loading states and click-to-filter, and a **priority filter** (High & urgent only) in the inbox.

---

## 4. Technology stack

| Layer | Choice | What it is used for |
|---|---|---|
| Frontend | **React 18 + TypeScript (strict)** + Vite | SPA with zero `any` in application code |
| Routing | React Router v7 (`createBrowserRouter`) | The routes below, deep-linkable (`?invoice=`, `?lead=`, …) |
| Styling | Tailwind CSS 3 (custom design tokens) | Warm-neutral canvas `#F7F8F5`, ink `#17211B`, brand green `#218653`, soft borders/radii/shadows |
| UI primitives | Hand-rolled accessible components (shadcn-style API) | Dialog (focus trap, Esc, portal), dropdown, tabs, chips, skeletons, empty states, toasts — no heavy UI-kit dependency |
| Icons | Lucide | All iconography |
| Forms/validation | React Hook Form + Zod | Every form; client-side validation mirrors DB constraints |
| Data layer | TanStack Query | Fetching/caching/invalidations through a single `DataClient` interface |
| Backend/DB/auth | Supabase (Postgres + Auth + RLS) | Real persistence when env vars are configured |
| Charts | Recharts | Invoiced-vs-collected bars, invoice status donut |
| Dates | date-fns (install-time) + a small local date module | Local-date (`yyyy-MM-dd`) semantics for due/follow-up logic |
| Notifications | Sonner | Success/error toasts |
| Testing | Vitest + @testing-library/react (+ jsdom) | Unit tests for every business rule |

Routes: `/` landing page · `/app` overview · `/cash-flow` · `/inventory` · `/pricing` · `/sales` · `/customers` · `/notifications` · `/settings` · `/admin` · `/auth` · `/auth/reset` · `/terms` · `/privacy`.

### Production polish
- **Explicit demo mode, never a silent fallback** — production (Supabase) data is the only thing real accounts see; the demo is a separate, clearly-labelled client-side workspace that judges/reviewers enter deliberately (see Demo mode). A missing backend no longer blanks the site: the landing page renders and the auth surfaces show the honest "Floww needs a backend" setup screen — both with a demo entry — instead of pretending sample data is production data.
- **Custom 404** — unknown URLs show a branded "This page doesn't exist" page with a way back (works signed in or signed out); unit tested.
- **Route-level error element** — any error thrown while rendering a route (including a lazy chunk that fails to load after a new deployment) shows a branded, retryable screen instead of React Router's raw error dump; unit tested.
- **Deploy-race chunk recovery** — every page is a lazy chunk; when a new deployment invalidates the chunk an open tab references, the app performs exactly ONE safe full page reload (guarded by `sessionStorage`, so a genuinely broken build can never loop the browser) and only then falls back to the error screen; unit tested.
- **Web app manifest** — installable app name, theme colors and icon.
- **Error boundary** — a crashing component shows a branded recovery screen (reload + technical details), never a blank white page; unit tested.
- **Loading states everywhere** — every table, card list and the notification center render skeletons while queries load; lazy route chunks get a branded splash instead of a blank flash; the auth page shows a "Checking your session…" card while a stored Supabase session is restored (no sign-in-form flash for returning users), and guarded routes show a splash — never a bounce to the sign-in form — while auth state resolves.
- **Explicit failure states** — failed data queries show a retryable error card (`Could not load your data`), never an empty list that looks like "no records"; a Supabase outage shows a retryable error screen instead of an infinite skeleton.
- **Offline awareness** — an amber banner appears the moment the browser goes offline (with honest per-mode wording), and disappears on reconnect.
- **Per-page document titles** — "Cash Flow · Floww" etc., restored on unmount.
- **Reduced motion** — `prefers-reduced-motion` disables all entry/panel/toast animations.
- **Document head** — theme-color, Open Graph tags, description.

---

## 5. AI usage (honest answer)

- **No AI model is used anywhere in this product.** Floww makes no AI claims in the UI.
- **Complaint classification** is a deterministic, editable **keyword/rule engine** (`src/lib/calculations/complaints.ts`): four rule tables (delivery, quality, payment/refund, service), priority escalation words, and a full “Why flagged?” audit of matched rules. It is inspectable, predictable and correctable by design.
- **Reply drafting** is **template-based** (`src/lib/calculations/reply.ts`): three tone templates combined with category-specific bodies, the user’s optional resolution line, and guards against unsupported promises. Deterministic — the same input always yields the same draft.
- **All money/status/stock/pricing logic** is pure, deterministic, unit-tested TypeScript. No generative AI touches calculations.
- During **development**, an AI coding assistant was used to write this codebase faster; every business rule above is implemented and verified with explicit unit tests, and every design decision (margin-not-markup, derived statuses, minor-unit money, no auto-send) is deliberate and documented.
- **Optional future AI**: the architecture leaves room for a server-side AI provider (Supabase Edge Function reading a server-only secret) to improve classification/drafts. The frontend would never hold such a key, and generated content would still be labelled a draft needing human review. This is *not implemented* — see Limitations.

---

## 6. Database and security

Schema lives in seven ordered migrations (`supabase/migrations/` — see the full list in the next section), all tables UUID-PK with timestamps, FKs and indexes:

```
workspaces, workspace_members,
customers, invoices, invoice_items, invoice_payments,
products, stock_movements, pricing_scenarios,
leads, lead_interactions, complaints, activity_logs,
admins, user_suspensions, admin_audit_log
```

- **Every business row carries `workspace_id`.**
- Money columns are `bigint` **minor units**; percentages are constrained; statuses/checks enforced in SQL (e.g. `base_status ∈ {draft, sent}`, `target_margin_pct < 100`).
- **Row Level Security is enabled on all 16 tables.** Every business policy goes through one security-definer helper:

  ```sql
  public.is_workspace_member(workspace_id)  -- member of the workspace AND not suspended
  ```
  so a browser-supplied workspace id can never be trusted blindly — membership is re-checked server-side on every read/write.
- **Data integrity is enforced by the database, not only the UI** (migration `0006`):
  - **Payments can never exceed the invoice total** — deferred constraint triggers check the final committed state of payments, line items and invoice discount/tax edits, and serialize concurrent writers with a row lock on the invoice (two racing payment requests cannot both slip under the cap).
  - **`invoice_id`, `lead_id`, `product_id` and `customer_id` must belong to the same workspace** as the row referencing them — a trigger per referencing table rejects forged cross-workspace ids even for the service role.
- **Account suspension** (migration `0006`): a row in `user_suspensions` is the single source of truth. `is_workspace_member()` consults it, so a suspended user loses **all data access immediately** — including through an already-signed-in session — and `create_workspace()` refuses them outright. The admin Edge Function additionally bans the account in Auth (no further sign-in) and revokes its refresh tokens. The suspension row is readable only by its owner (so the app can show an honest "your account is suspended" screen with the reason) and writable only by the service role.
- **Admin audit log** (`admin_audit_log`): records admin, target user, action, reason and time for every suspension/unsuspension. Written **only** by the Edge Function (no client insert policy exists), readable **only** by admins.
- **Supabase Auth** (email/password) for real accounts; sign-up → create-workspace onboarding; password reset via emailed one-time links. Only the **anon key** is used client-side. The service-role key (and any AI key) must never appear in `VITE_*` variables.
- Paid/partial/overdue statuses and stock levels are **derived, not stored**, so they can never contradict the underlying records.
- **Demo mode is explicit and isolated**: Supabase remains a hard requirement for real accounts. If the env vars are missing, real sign-in is impossible and the auth surfaces show the branded “Floww needs a backend” setup screen with exact instructions — plus a demo entry so the product can still be explored. Demo mode (separate client-side workspace, clearly badged) never coexists with a real session: entering it drops the query cache and remounts the tree, so demo and production data can never mix in one view.

Migrations, in the order they must be applied:

| File | What it does |
|---|---|
| `0001_init.sql` | Core schema (13 business tables) + RLS + `create_workspace()` RPC |
| `0002_workspace_creation.sql` | Fixes workspace creation + membership hardening |
| `0003_percent_discount_tax_numeric.sql` | Percent discount/tax values become `numeric` (7.5% VAT survives) |
| `0004_sku_case_insensitive.sql` | SKU uniqueness becomes case-insensitive |
| `0005_admin.sql` | `admins` table + auto-promotion of the first workspace owner |
| `0006_admin_suspension_integrity.sql` | Account suspension, admin audit log, payment-cap + cross-workspace integrity |
| `0007_invoice_product_stock.sql` | Product-linked invoice lines, `sale` movement reason, same-workspace guard for `product_id` |

Environment variables (`.env.example`):

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Both are required. If either is missing → the app shows the **setup screen** (what to create, which SQL to run, which keys to copy).

---

## 7. Run locally

```bash
# 1. Install
npm install

# 2. Configure Supabase (required for real accounts — NOT required for the demo)
cp .env.example .env          # then fill in VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
#    No backend at hand? Skip this step: `npm run dev` still starts, the landing
#    page and the demo workspace work fully (the demo is client-side only).

# 3. Supabase setup
#    - Create a project at supabase.com
#    - SQL Editor → run ALL SEVEN migrations IN ORDER (fresh project):
#        0001_init.sql
#        0002_workspace_creation.sql
#        0003_percent_discount_tax_numeric.sql
#        0004_sku_case_insensitive.sql
#        0005_admin.sql
#        0006_admin_suspension_integrity.sql
#        0007_invoice_product_stock.sql
#      (Existing project that already ran 0001–0006: just run 0007.)
#    - Sign up once in the app (creates an auth user)
#    - ⚠️ seed.sql is a DEMO fixture: it creates the "Nokshi Craft House" sample
#      workspace and makes the most recently signed-up user its owner.
#      NEVER run it on a production database — it would fabricate business
#      records and reassign workspace ownership. Local/demo databases only.

# 4. (Optional, local verification) scripts/pg_test_rig.py applies all seven
#    migrations to a disposable local PostgreSQL (with a Supabase-shaped auth
#    stub) and asserts the security guarantees end-to-end: pip install pgserver
#    && python3 scripts/pg_test_rig.py .

# 4. Develop / verify
npm run dev          # http://localhost:5173
npm run typecheck    # tsc -b, strict
npm run lint         # eslint (flat config)
npm test             # vitest run
npm run build        # production build to dist/
npm run preview      # serve the production build
```

### Admin panel (`/admin`) — optional

A support panel for viewing user accounts and stopping illegal use. **There is no impersonation** — admins can never sign in as another user; the only account action is suspend/unsuspend.

1. Run `supabase/migrations/0005_admin.sql` **and `0006_admin_suspension_integrity.sql`** (0005 adds the `public.admins` table + RLS and auto-promotes the first workspace owner; 0006 adds suspension state, the audit log and the integrity triggers).
2. Deploy the Edge Function and set the server-only key (the platform injects `SUPABASE_SERVICE_ROLE_KEY` on most projects; the custom `FLOWW_*` names are the fallback when it does not):
   ```bash
   supabase functions deploy admin-users
   # only if the runtime does not inject the key:
   supabase secrets set FLOWW_SERVICE_ROLE_KEY=<sb_secret_...>
   ```
3. Sign in — a **User accounts** entry appears in the sidebar's Admin section.

Additional admins are added manually (SQL Editor — no app user can self-promote):

```sql
insert into public.admins (user_id) values ('<auth user uuid>');
```

What admins see: total accounts (plus suspended count), workspaces, new/active/never-signed-in counts, and a searchable table (email, workspace, signed-up, last sign-in, status). **Suspend** requires a typed reason (1–500 chars, stored in the audit log); **Unsuspend** reverses it. Both are performed entirely server-side by the `admin-users` Edge Function, which:

- re-verifies the caller is an admin with the service-role key on every request;
- **refuses to suspend the caller or any other admin** (demote via SQL first);
- writes the suspension row first — Row Level Security cuts off **all data access immediately**, even for an already-signed-in session, and `create_workspace()` starts refusing;
- bans the account in Auth (no further sign-in) and revokes its refresh tokens;
- appends an audit row (`admin_audit_log`: admin, target, action, reason, time) that only admins can read and nobody but the server can write.

A suspended user sees an honest full-screen notice with the recorded reason and an appeal address; nothing in their workspace is read or changed.

---

---

## 8. Limitations (honest)

- **Single-owner workspaces.** Create-workspace onboarding works; *joining* an existing workspace / invitations is not implemented (no fake invite UI is shown).
- **No outbound messaging.** Nothing is emailed/SMS-ed — invoice “Mark as sent” records state, it does not deliver anything, and reply drafts are copy-and-paste by design. (Password-reset emails are the one exception — they are transactional, triggered only by the user.)
- **Rule-based classifier.** Keyword detection is intentionally transparent but shallow — sarcasm, multilingual text and context can defeat it; users can always correct category/priority.
- **No optional AI integration is implemented.** The safe architecture (Edge Function + server-only secret) is described but out of scope here.
- **Global search is client-side** over the workspace’s loaded records (fast at small-business scale; server-side search would come with pagination).
- **Editing an invoice replaces its line items** (delete + reinsert) — simple and correct for MVP, not audit-grade. The database payment-cap trigger still validates the final committed state of every edit.
- **Suspension is deployment-wide.** There are no workspace-level bans or temp bans with expiry; an unsuspend is all-or-nothing. The report/appeal addresses shown to users are **placeholders on the reserved `.example` domain** until you set real ones in `src/lib/config.ts`.
- **Print view** relies on the browser print dialog (no PDF generation server-side).
- **Multi-currency** changes formatting only; conversion rates are out of scope.
- **Accessibility** covers focus trapping, labels, ARIA roles and keyboard paths for the main flows, but a full screen-reader audit has not been done.
- Partial stock quantities (kg) are supported and invoice lines linked to products deduct stock **when the invoice is sent** — but there are no automated credit notes: returning goods is a manual stock-in, and payments never touch stock.
- **Auth deep-link behaviour depends on Supabase URL configuration** — the app handles the session exchange, but the Site URL / redirect allow-list must match the deployment (see Deployment and Troubleshooting). A misconfigured allow-list surfaces as an error from Supabase, not as an app bug.
- **The deployed chunk-reload guard is per browser session** — after a deploy, each open tab recovers once on its next in-app navigation; a tab sitting on an already-loaded page keeps working until it navigates. A genuinely broken build still shows the branded error screen (by design, no infinite reload loop).
- **Sign-out is client-initiated** — a suspended user’s open tab learns about the suspension on its next auth event or reload; the database itself cuts off data access immediately (RLS), so this only affects the UI, not data safety.
- **Demo mode is per-browser, single-user** — demo data lives in that browser's `localStorage` (shared by design with nothing and no one; a second demo visitor on the same machine sees the same demo data). It has no locking, no sync and no history beyond the activity log — deliberately out of scope for a judging aid.
- **The demo seed is not refreshed automatically** — dates in the seed are relative to when it is (re)built, so a long-lived demo workspace can drift from "today"; use Settings → Reset demo data for a fresh, current seed.

---

## 9. Testing

```bash
npm test
```

271 unit tests across 25 files verify the rules behind all five problems — plus the data
clients in `tests/data-clients.test.ts` (which pin the exact request payloads sent to
Supabase), the app-shell components (error boundary, 404, route error element, deploy-race
chunk recovery, page titles), the admin/legal/auth surfaces including the sign-in race
regressions, and the end-to-end demo-mode suite:

| Problem | Concrete test examples |
|---|---|
| **Cash flow** | `computeInvoiceTotals` (subtotal/discount-before-tax/rounding); `deriveInvoiceStatus` — *a fully paid invoice is never overdue even far past its due date*, due-today is not overdue, partial ≠ unpaid; payments can never exceed the balance |
| **Inventory** | `stockStatus` boundaries (≤0 out, ≤reorder low, above in); `suggestedReorderQty = max(2×reorder − stock, reorder)`; stock-out below zero blocked unless allowed |
| **Pricing** | ৳220 cost @ 30% **margin** → ৳314.29 (and *not* the ৳286 markup result); break-even uses `ceil` (9,429 contribution / ৳12,000 fixed → 2 units); margin ≥ 100% rejected; contribution ≤ 0 → no break-even; planned-volume profit **and** loss correct |
| **Sales** | follow-up overdue / due-today / scheduled / none; won & lost leads excluded from alerts; `leadsNeedingFollowUp` matches the records exactly |
| **Customer care** | delivery/quality/refund/service classification with matched-rule audit; neutral feedback not flagged; escalation words → urgent priority; all three reply tones differ and never invent promises |
| **Admin & suspension** | summary counts (incl. suspended); suspension reason validation (required, ≤500 chars); `suspensionBlockedReason` — never self, never admins, never twice; the admin page renders suspend/unsuspend with the required-reason dialog and **no impersonation**; the Edge Function's static security guarantees (admin re-verification, auth ban, token revocation, audit write, no `generateLink`); migration `0006`'s enforcement statements are pinned so a later edit cannot silently drop them |
| **Invoice ↔ stock** | `invoiceStockDeltas` — net change per product when a sent invoice is created, edited (reduce → stock returns) or a line is removed; `validateInvoiceStock` — product named with exact shortage, fractional kg, duplicate lines summed, sent-edit judged on the NET change only, negative-stock policy short-circuit; migration `0007`'s product-workspace guard and `sale` reason are pinned |
| **Auth & legal** | the reset page: short/mismatched passwords rejected before the server, successful update ends the recovery session, expired links are reported honestly, suspended accounts are refused; the Terms/Privacy pages state prohibited use, admin visibility, suspension policy and the report address; the sign-up card links both; **the sign-in race regressions** — a just-signed-in user is never bounced back to an empty sign-in form, a stale auth resolution can never resurrect a signed-out user, and a new sign-up always lands on workspace onboarding and then `/app`; the router error element and the one-safe-reload chunk recovery are exercised end-to-end |
| **Demo mode** | the full app tree with Supabase deliberately UNCONFIGURED: "Try the demo" enters the seeded workspace (`/app`, Nokshi Craft House, DEMO badge); sign-out leaves the demo back to the signed-out surface; the unconfigured auth screen offers a working demo entry; a remount (reload) restores the session; no Supabase user is ever exposed in demo (no admin entry) |
| **Cross-cutting** | the seed fixture is internally consistent (payments ≤ totals; every required status present); attention engine derives all four alert kinds; grouped global search finds records |
| **Notifications & print** | severity split puts only overdue invoices / stock-outs in "Critical"; snooze map honors multi-day durations; "Done" dismissals carry a state signature — a changed balance/stock/follow-up re-alerts, an unchanged one stays hidden; amount-in-words covers poisha/cents, lakh/crore (BDT/INR) and billion/million (USD/EUR/GBP) scales |

React Testing Library + jsdom are wired up (`tests/setup.ts`) for component tests; the suite covers the pure business rules (where correctness bugs live) and the UI/security surfaces added in this milestone.

### Database-level verification (real PostgreSQL, beyond unit tests)

The SQL guarantees of migration `0006` were verified **behaviorally** against a real PostgreSQL (Supabase's auth schema, roles and RLS emulation included) with `scripts/pg_test_rig.py`: 44 checks covering RLS isolation, instant data loss on suspension, workspace-creation refusal, membership hiding, audit-log read/write policy, the payment cap (including a genuine two-connection concurrency race — exactly one writer wins), cross-workspace reference rejection (even for the service role, now including product-linked invoice lines), the `sale` movement reason, workspace cascade deletes, SQL-vs-JS rounding parity, and migration idempotency. Run it yourself against a disposable local database:

```bash
pip install pgserver
python3 scripts/pg_test_rig.py .
```

> **Playwright browser smoke tests were not added** — they need a browser download that is not available in this build environment. The app was instead manually smoke-tested end-to-end in a real headless Chrome (every page, dialogs, search, payment, reply drafting, mobile overflow checks).

---

## 10. Deployment

**Frontend (Vercel or Netlify):**
1. Push this repository to GitHub.
2. Import it into Vercel/Netlify — framework **Vite** is auto-detected. SPA routing works out of the box: `vercel.json` (Vercel rewrite) and `public/_redirects` (Netlify, shipped inside `dist/`) fall back to `index.html` for deep links like `/cash-flow` or `/auth/reset`. **If you deploy somewhere else** (S3, GitHub Pages, plain nginx, cPanel), you MUST configure the SPA fallback yourself — serve `index.html` for every unknown path — or deep links will 404 (see Troubleshooting).
3. Build command `npm run build`, output directory `dist`.
4. Add the two environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) from your Supabase project’s API settings (see `.env.example`). **Required** — without them the deployed site shows the “Floww needs a backend” setup screen. Never put a service-role key in a `VITE_*` variable.
5. Supabase → Authentication → URL Configuration:
   - **Site URL**: your deployed URL (e.g. `https://your-domain.com`) — this is where confirmation links land.
   - **Redirect allow-list**: add at minimum
     `https://<your-domain>/auth/reset` (password-reset landing) and
     `https://<your-domain>/**` if you want all app routes reachable after email-link sign-in.
   With the default “Confirm email” enabled, a confirmation link pointing at an unlisted URL fails with *Redirect URI not allowed* and the user cannot finish signing up.

**Supabase:**
1. Create the project; run the migrations **in order** (`0001_init.sql` → `0007_invoice_product_stock.sql`, all seven) in the SQL editor.
2. Deploy the admin Edge Function if you use the admin panel: `supabase functions deploy admin-users` (then `supabase secrets set FLOWW_SERVICE_ROLE_KEY=<sb_secret_...>` only if the runtime does not inject the key).
3. Sign up once in the deployed app to create your admin account.
4. Auth → enable Email provider. The service-role key is used only by the Edge Function server-side — never in the frontend.
5. **Do not run `supabase/seed.sql` on a production database** — it is a demo fixture that creates a sample workspace and makes the most recently signed-up user its owner. Local/demo databases only.

---

## 11. Troubleshooting

### “I have to enter my email and password twice to sign in”

Fixed in this codebase. The root cause was a race between the sign-in call and the app’s auth listener: `signInWithPassword` resolved (and the auth page navigated to `/app`) *before* the provider’s `onAuthStateChange → resolve()` chain had fetched the user, so the route guard saw “no user” and bounced the just-signed-in person back to an empty sign-in form. Three changes fixed it:

- `RequireReady` now **waits** (branded splash) while auth is resolving instead of redirecting, and shows a retryable error screen when Supabase cannot be reached (instead of pretending the user is signed out).
- The auth page added a **safety net**: a user who is signed in AND has a workspace is redirected into the app instead of sitting on the sign-in form.
- The provider **sequences** its resolutions, so a slow stale auth event (e.g. a token refresh that finishes after a sign-out) can never overwrite newer state.

If it reappears: check the browser console for the exact order of Supabase auth events, and confirm you are on a build that includes `src/app/require-ready.tsx`’s splash-on-resolving logic (`tests/auth-race-regression.test.tsx` pins the behavior).

### “Webpage not found” (browser 404 screen)

The app itself always answers any known route — including a branded 404 page for unknown ones — so a browser-level “webpage not found” is the **host** refusing the URL before the app loads. In order of likelihood:

1. **SPA rewrite not applied by the host.** Deep links (`/cash-flow`, `/auth/reset`, `/settings`) need the host to serve `index.html` for unknown paths. Verify: `vercel.json` (Vercel) and `public/_redirects` (Netlify) are in the repo and land in the deployed output. **Not using Vercel or Netlify?** configure the fallback yourself (e.g. nginx `try_files $uri /index.html;`, S3/CloudFront error-document, GitHub Pages 404 hack). Quick test: open `https://<your-domain>/cash-flow` directly — if it 404s but `/` works, it is the rewrite.
2. **Supabase redirect URLs misconfigured.** The confirmation / password-reset email link must be allow-listed in Supabase → Authentication → URL Configuration, or GoTrue refuses with *Redirect URI not allowed* (which some mail clients render as a broken link page). Add the exact URLs from the Deployment section.
3. **Lazy chunk gone after a deploy.** An open tab can hold references to hashed chunk files that a new deployment deleted; clicking into a page then fails to load it. The app now recovers by doing **one** safe full reload (see “Deploy-race chunk recovery” above) and otherwise shows the branded error screen. If a user still sees the browser’s own 404, ask them to hard-refresh once — that is the same recovery by hand.

If you can reproduce it, note the exact URL, the visible text, and the hosting provider — those three determine which case it is.

---

## 12. What we would build next (prioritized)

1. **Workspace invitations & roles** (owner/member) with email invites.
2. **Invoice delivery**: shareable invoice link + PDF download; optional email via a server-side provider.
3. **Recurring reminders**: due-date reminders per invoice/lead with digest emails.
4. **Server-assisted triage (optional AI)**: Edge Function with a server-only key for better complaint categorization and reply suggestions — always shown as editable drafts with provenance.
5. **Low-stock purchase suggestions** per supplier (invoice-driven stock deduction is now built in).
6. **Expense tracking** next to receivables so cash flow shows net position.
7. **Multi-user activity audit** (actor attribution per row) and pagination/server-side search as data grows.
8. **Bangla localization** (the audience is Bangladeshi small businesses; `bn-BD` formatting is already handled by the formatter layer).

---

## 13. Credits

- [React](https://react.dev), [Vite](https://vitejs.dev), [TypeScript](https://www.typescriptlang.org) — core stack (MIT).
- [Tailwind CSS](https://tailwindcss.com) — styling system; the Floww palette/tokens are our own configuration of it (MIT).
- [TanStack Query](https://tanstack.com/query), [React Hook Form](https://react-hook-form.com), [Zod](https://zod.dev), [React Router](https://reactrouter.com) — data, forms, validation, routing (MIT).
- [Supabase](https://supabase.com) — open-source Postgres/Auth/RLS platform (Apache-2.0 client lib).
- [Recharts](https://recharts.org) — charts (MIT). [Lucide](https://lucide.dev) — icons (ISC). [Sonner](https://sonner.emilkowal.ski) — toasts (MIT). [date-fns](https://date-fns.org) — date utilities (MIT). [Inter](https://rsms.me/inter/) — typeface (SIL OFL).
- UI primitives (dialog, dropdown, tabs, chips, skeletons) are original implementations in this repository, inspired by the accessible-pattern conventions popularized by shadcn/ui and Radix — no third-party component code was copied.
- All sample data (Nokshi Craft House, its customers, products, invoices, leads and messages) is **fictional** and written for this project.

---

*Floww — Grow in a Flow. Know what needs attention. Take action before it becomes a problem.*
