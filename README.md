# Stationery

A student-focused storefront and document-printing workflow for the University of Dodoma community.

## Current capabilities

- Storefront for printing, photocopying, university forms, binding and stationery products.
- Customer order submission to Supabase, including PDF and Word attachments, page-count assistance and order tracking.
- Two document submission paths: upload a completed document, or create a UDOM cover page and attach the assignment PDF.
- Group customer details and cover-page generation.
- Admin order management, status updates, file access, PDF print-agent integration and print retries.
- Sales reporting, Excel exports, management reporting, inventory and price-change audit panels where their optional SQL setup has been applied.
- Optional Android Chrome push notifications.

Payment-gateway checkout is not currently part of the application. Integrate a provider only after merchant onboarding and payment-status requirements are confirmed.

## Technology

- React 19 + Vite
- Supabase: Postgres, Auth, Storage and server-side order pricing
- Vercel: hosting and scheduled document-retention endpoint
- Firebase Cloud Messaging: optional browser push notifications
- Windows print agent: local service for sending PDF jobs to a Windows printer

## Run and test

Requirements: Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
npm test
npm run build
```

Create `.env.local` with the public browser configuration:

```env
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR-PUBLISHABLE-KEY
```

Never put a Supabase service-role key, Firebase service-account JSON, webhook secret or other server secret in a `VITE_*` variable or browser code. Configure server-only values in Vercel/Supabase secret settings. Do not commit real environment files.

## Architecture at a glance

| Area | Main location | Responsibility |
|---|---|---|
| Customer storefront | `src/App.jsx` | Page composition, customer form state and checkout orchestration |
| Admin operations | `src/Admin.jsx` | Authentication-gated order operations and print workflow |
| Analytics | `src/AdminAnalytics.jsx`, `src/lib/analytics.js` | Reporting UI, date ranges and summaries |
| Management | `src/ManagementDashboard.jsx`, `src/lib/management.js` | Management reporting |
| Inventory | `src/InventoryPanel.jsx`, `src/lib/inventory.js` | Stock-management UI and data operations |
| Audit | `src/AuditPanel.jsx`, `src/lib/audit.js` | Price-change activity |
| Document cover | `src/DocumentStudio.jsx`, `src/config/document.js` | UDOM cover editor, PDF generation and editable defaults |
| Business rules | `src/lib/pricing.js`, `src/lib/documents.js`, `src/lib/catalogue.js` | Pricing, file validation, catalogue mapping and cart helpers |
| Integrations | `src/lib/supabase.js`, `src/lib/pushNotifications.js`, `api/` | Supabase client, push registration and server endpoints |
| Database | `supabase/` | SQL setup, policies, functions, triggers and migrations |
| Printing | `windows-print-agent/` | Windows-side printer connection and job execution |

The application is not being rewritten into a new framework. Large page components still coordinate some workflows; extract logic into `src/lib/` only when it is a stable, independently testable responsibility. Avoid splitting components merely to increase file count.

## Where to make common changes

- **Service prices:** Supabase `price_list` table (keys are defined in `src/lib/pricing.js`). The database applies authoritative order totals.
- **Shop product names, prices, images and order:** Supabase `stationery_products` table after the catalogue migration has been applied. The storefront uses the database catalogue as its source of truth. If it cannot load, it shows an error and retry action instead of displaying potentially outdated fallback prices.
- **Cover-page default college, department, programme, student fields and group-size limits:** `src/config/document.js`.
- **Service cards, paper sizes, colour choices and customer-page composition:** `src/App.jsx`.
- **Allowed document formats, maximum upload size, file naming and page counting:** `src/lib/documents.js`.
- **Retention duration and eligible order statuses:** `api/_retention.js`.
- **Admin/printing configuration:** `src/Admin.jsx`, `src/lib/` printing helpers and `windows-print-agent/`.

See [Human maintenance guide](docs/HUMAN-MAINTENANCE.md) for the detailed change map and safe workflow.

## Supabase setup

SQL files are incremental and some are optional. Read each file's header before running it. For a fresh project, follow the setup order documented in the SQL files and operational guides; do not blindly replay production SQL against an existing database. Optional panels require their corresponding SQL objects:

- Inventory: `supabase/inventory.sql`
- Price-change audit: `supabase/audit-price-changes.sql`
- Print-status history: `supabase/print-status-history.sql`
- Management reports: `supabase/management-reporting.sql` and `supabase/management-printing.sql`

The production catalogue migration is tracked in the outstanding catalogue-migration change (PR #19). It extends the inventory product table for shop fields and makes the database authoritative for stationery-order pricing. Production was reported as already migrated; verify migration version `20261203165141` in Supabase before applying or replaying it in any environment.

## Deployment and operations

- Vercel builds the Vite application and serves the API routes in `api/`.
- `vercel.json` contains the scheduled cleanup route. Retention removes eligible stored files after 48 hours while preserving order/reporting records.
- The print agent must be installed and running on the Windows computer connected to the printer. See `windows-print-agent/README.md`.
- Push notification setup is documented in [docs/order-push-notifications.md](docs/order-push-notifications.md).

## Quality checks

The repository uses Node's built-in test runner; no additional test dependency is required.

```bash
npm test
npm run build
```

The GitHub Actions workflow runs both checks on pull requests and pushes to `main`. A green build does not replace testing real Supabase policies, checkout, notifications, PDF generation or physical printing in the relevant environment.
