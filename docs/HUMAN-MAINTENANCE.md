# Human maintenance guide

This guide maps the existing Stationery application for developers. It is not a proposal to rebuild it.

## Working rules

1. Start from latest main and create a focused branch.
2. Find the source of truth before changing a value. Prefer the database for live business data and a single config module for fixed application defaults.
3. Keep React components responsible for rendering and interaction. Put reusable business rules and data transformations in src/lib/.
4. Do not duplicate pricing or authorization rules in the browser. The database/server remains authoritative.
5. Never commit .env files or expose service-role credentials.
6. Make the smallest safe change, add a regression test, run npm test and npm run build, then verify the preview.
7. Search imports and dynamic references before removing any helper.

## Project map

- src/App.jsx: storefront, customer form state and order workflow coordinator.
- src/Admin.jsx: authentication-gated admin order and print operations.
- src/AdminAnalytics.jsx and src/lib/analytics.js: sales reporting UI and calculations.
- src/ManagementDashboard.jsx and src/lib/management.js: management reports.
- src/InventoryPanel.jsx and src/lib/inventory.js: inventory UI and data operations.
- src/AuditPanel.jsx and src/lib/audit.js: price-change activity.
- src/DocumentStudio.jsx: cover editor and PDF generation.
- src/config/document.js: editable cover defaults and group-size limits.
- src/lib/pricing.js: service price rules and quote calculations.
- src/lib/catalogue.js: product mapping, catalogue loading and cart helpers.
- src/lib/documents.js: upload validation, storage paths and page counting.
- src/lib/export*.js: report generation.
- src/lib/supabase.js: browser Supabase client.
- src/lib/pushNotifications.js and src/PushNotifications.jsx: browser push registration.
- api/: server-side endpoints and document retention.
- supabase/: SQL schema, policies, functions, triggers and migrations.
- windows-print-agent/: Windows printer bridge.
- tests/: Node built-in regression tests.

## Configuration change map

| Change | Source of truth | Notes |
|---|---|---|
| Printing/copying/form/binding prices | Supabase price_list; keys in src/lib/pricing.js | Database recalculates authoritative totals. |
| Product name, price, image, category, order | Supabase stationery_products after catalogue migration | Check migration is present in the target environment. |
| Catalogue loading and cart mapping | src/lib/catalogue.js | Database is the source of truth; failures show a retry rather than stale fallback prices. |
| UDOM cover defaults and group size | src/config/document.js | PDF drawing stays in DocumentStudio.jsx. |
| Upload formats, max size, page counting | src/lib/documents.js | Server validation and storage policies must agree. |
| Service cards, paper sizes, colour options | src/App.jsx | UI choices only; not authoritative prices. |
| Retention window and eligible statuses | api/_retention.js | Verify scheduled Vercel route after changes. |
| Printer behavior | windows-print-agent/ and src/Admin.jsx | Test with the actual printer. |
| Push behavior | src/PushNotifications.jsx, src/lib/pushNotifications.js and Supabase function | Never expose service credentials in browser code. |

## Tests and release

Pure business functions are tested with Node's built-in node:test runner. Add deterministic tests for calculations, date boundaries, file validation and data transformations. Use mocks for Supabase-dependent unit tests and keep live RLS/storage/printing checks in the manual release checklist.

Run npm test and npm run build. A successful build does not prove live Supabase connectivity, push delivery or physical printing.

## Manual release checklist

- [ ] Storefront works on mobile and desktop.
- [ ] Product catalogue and prices match database values.
- [ ] Cart add/remove/quantity changes work.
- [ ] Every order type saves with the expected database total.
- [ ] PDF, DOCX and DOC upload behavior is correct; unsupported and oversized files are rejected.
- [ ] Both document submission modes generate the expected PDF.
- [ ] Order tracking works.
- [ ] Admin login, order visibility and status transitions work.
- [ ] PDF print, retry and Print all work with the Windows agent.
- [ ] Analytics and Excel export match a known date range.
- [ ] Push permission, device registration and a real status push work.
- [ ] Retention deletes eligible files only and preserves order history.

## Known boundaries

App.jsx and Admin.jsx still coordinate multiple workflows. Extract one stable responsibility at a time with tests; do not perform a wholesale component split. SQL migrations require separate review of policies, triggers and rollback instructions.
