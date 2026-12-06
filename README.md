# Stationery

A student-focused printing and stationery web shop for the University of Dodoma: customers order printing, photocopying, binding and stationery, attach PDF or Word files, and track their order. The shop owner manages orders, printing, stock and reports from `/admin`.

## Where to start

| I want to... | Read |
|---|---|
| Change a price, product, image, wording or limit | [docs/CONFIGURATION.md](docs/CONFIGURATION.md) |
| Understand how the code is organised | the Architecture section below |
| Set up phone notifications | [docs/order-push-notifications.md](docs/order-push-notifications.md) |
| Set up printing on the shop computer | [windows-print-agent/README.md](windows-print-agent/README.md) |
| See what the last clean-up changed | [docs/REFACTORING.md](docs/REFACTORING.md) |

## Tech stack

- React + Vite (customer site and admin area)
- Supabase: database, authentication, private file storage, Edge Functions
- Vercel: hosting, a small serverless function and a daily cleanup job (`api/`, `vercel.json`)
- A local Node service for printing (`windows-print-agent/`)

## Architecture

The code is grouped by what the shop does, not by file type. Pages (`.jsx`) only show things and collect input; the business rules are plain JavaScript files next to them, which can be tested without a browser.

```
src/
├── main.jsx                      starts the site (/) or the admin area (/admin)
├── App.jsx                       the customer page: layout and forms, calls the features below
├── config/
│   └── business.js               EDIT HERE: branding, default prices, limits, order types, statuses
├── lib/supabase.js               the one Supabase client
└── features/
    ├── shop/                     Shop
    │   ├── catalogue.js            loads products from the database, error handling
    │   └── cart.js                 the shopping bag rules
    ├── documents/                Documents
    │   ├── documents.js            allowed files, storage paths, page counting (PDF and Word)
    │   ├── pageCountNote.js        the message shown under "number of pages"
    │   ├── pdf-combine.js          cover page + assignment into one PDF
    │   └── DocumentStudio.jsx      the student cover-page and A4 editor
    ├── orders/                   Orders
    │   ├── pricing.js              cost of printing, copying, forms and binding
    │   ├── submitOrder.js          checks the form, uploads the file, saves the order
    │   ├── trackOrder.js           customer order tracking
    │   └── duplicates.js           flags a possible double order in the admin queue
    ├── notifications/            Notifications
    │   ├── pushNotifications.js    Firebase set-up for the owner and for customers
    │   ├── PushNotifications.jsx   the owner's "enable alerts" control
    │   └── OrderUpdates.jsx        the customer's "tell me when it is ready" control
    └── admin/                    Administration (and the print queue)
        ├── Admin.jsx               sign-in, order list, status changes, print queue
        ├── excelShared.js          shared Excel download code
        ├── management/             Management tab: figures, charts, printing report
        ├── inventory/              Inventory tab: products, prices, stock, shop fields
        ├── audit/                  Activity log tab: price, stock and status history
        └── sales/                  older Sales analytics tab and its Excel export
api/
├── cleanup-expired-files.js      daily job: deletes printed documents after 48 hours (needs CRON_SECRET)
├── _retention.js                 the deletion rules (a leading _ means it is not a web address)
└── firebase-config.js            hands the public Firebase settings to the browser
supabase/                         SQL files (run in order, see below) and Edge Functions
windows-print-agent/              sends PDFs to the shop printer
tests/                            automatic checks: run with `npm test`
```

Payments: the system records what each order costs and reports revenue, but it does not take online payments yet.

### How an order travels

1. **Shop / Orders** (`App.jsx` → `submitOrder.js`): the customer's choices are checked, the file is uploaded to the private `print-jobs` bucket, and the order is saved.
2. **Database** (`supabase/*.sql`): triggers re-price the order from the price list and product catalogue, so the browser cannot choose its own price, and stock is reduced through one controlled function.
3. **Notifications** (Edge Functions): the owner is told of a new order; the customer is told when the status changes.
4. **Printing** (`Admin.jsx` + `windows-print-agent/`): the admin sends PDFs to the printer using short-lived signed links.
5. **Retention** (`api/`): 48 hours after printing, the stored file is deleted. The order and its money records stay.

### Rules to keep when changing code

- Prices are decided by the database. Never trust a price or total sent from the browser.
- Customer files stay in the private bucket and are opened only with signed links.
- New business rules go in a plain `.js` file with a test in `tests/`, not inside a component.
- Run `npm test` and `npm run build` before every deploy.

## Run locally

1. Install Node.js (20.19+ or 22.12+).
2. Create `.env.local` with your Supabase project values:

```
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR-PUBLISHABLE-KEY
```

3. Run `npm install` then `npm run dev`, and open http://localhost:5173.
4. `npm test` runs the automatic checks; `npm run build` makes the production build.

Set the same two variables in your Vercel project settings for the deployed site. `vercel.json` makes `/admin` work when opened directly.

### Server-side settings (Vercel project settings, never in the code)

| Name | Used by | Purpose |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | `api/cleanup-expired-files.js` | lets the cleanup job delete stored files. Secret: server only |
| `CRON_SECRET` | `api/cleanup-expired-files.js` | proves a cleanup request comes from Vercel's scheduler |
| `SUPABASE_URL` (optional) | `api/cleanup-expired-files.js` | defaults to `VITE_SUPABASE_URL` |
| `FIREBASE_*` | `api/firebase-config.js` | public Firebase web settings for notifications |

The cleanup job runs once a day (`vercel.json`). Vercel's free plan allows no more often than daily.

## Supabase setup

Run these files in the Supabase SQL editor, in this order:

1. `supabase/stationery-orders.sql` — orders table, public order submission, safe public tracking
2. `supabase/printing-system.sql` — admin allowlist, PDF storage bucket, print columns and admin policies
3. `supabase/printing-hardening.sql` — stricter checks on statuses, file paths and print options, and tighter permissions
4. `supabase/pricing-and-analytics.sql` — price list, page counts, and server-side totals
5. `supabase/word-documents.sql` — lets customers upload Word (.docx/.doc) as well as PDF
6. `supabase/management-reporting.sql` — read-only reporting functions for the admin Management tab (adds functions only, safe to re-run)
7. `supabase/management-printing.sql` — read-only printing report for the Management tab's Printing section (run after the file above; adds one function, safe to re-run)
8. `supabase/print-status-history.sql` — optional: logs every order status change so the Printing tab can count print attempts, failures, retries and reprints (adds one table and one trigger on orders; read the header of the file first)
9. `supabase/inventory.sql` — optional. Adds the Inventory tab's tables (products and stock movements), a stock-recording function and a stock view. Admin-only, safe to re-run. Without it the Inventory tab shows a message asking you to run it.
10. `supabase/audit-price-changes.sql` — optional. Records every price change (old price, new price, who, when) for the Activity log tab. Append-only, admin-read-only, safe to re-run. It cannot block a price change.
10b. `supabase/audit-product-price-changes.sql` — optional. Also logs product price edits made in the Inventory tab (run after steps 9 and 10).

11. `supabase/product-catalogue.sql` — the database-controlled shop catalogue (run after steps 4 and 9). Seeds the nine approved products once and makes the database price every stationery order. Re-run it after re-running `inventory.sql`.
12. `supabase/stationery-customer-notifications.sql` — optional. Tables for customer order-update notifications. Needs the Edge Functions in `docs/order-push-notifications.md`.
13. `supabase/stationery-push-notifications.sql` — optional. Tables for the shop owner's new-order alerts.

`supabase/document-retention.sql`, `repair-admin-access.sql` and `repair-order-permissions.sql` are one-off fixes; run them only when the matching problem appears.

Then create the first admin:

1. In Supabase, open Authentication > Users and create the admin user (email and a strong password).
2. Run `supabase/seed-admin.sql` (it makes `derickmwesiga44@gmail.com` an admin and stops with a clear message if that user does not exist yet).
3. Turn off public sign-ups in Authentication settings.
4. Open `/admin` and sign in.

Run the files in the same order whenever you set up a new Supabase project.

## Prices

Printing and binding prices are in the `price_list` table and in `src/config/business.js` (defaults). Product prices are in the `stationery_products` table. Both are explained in [docs/CONFIGURATION.md](docs/CONFIGURATION.md). The database recalculates every order total when the order is saved, so customers cannot change what they are charged.

## Phone order notifications

Optional phone alerts for the owner and for customers. See [the setup guide](docs/order-push-notifications.md).

## Roadmap

1. Confirm real support details and collection/delivery options
2. Add rate limiting or a captcha for public order submission
3. Integrate an appropriate Tanzanian payment provider after business requirements are confirmed
4. Test security, mobile usability, backups and deployment
