# Clean-up record

What the maintainability clean-up changed. No feature, price, database table or setting was changed or removed.

## Structure

- Source files moved from a flat `src/` and `src/lib/` into `src/features/{shop, documents, orders, notifications, admin}` (admin has management, inventory, audit and sales folders). Only file locations and import paths changed.
- New `src/config/business.js` holds branding, default prices, limits, order types, statuses and file rules that used to be spread over several files.
- `App.jsx` no longer contains business rules. These moved to testable files:
  - `features/orders/submitOrder.js`: form checks, file upload, building and saving the order (about 100 lines removed from `App.jsx`)
  - `features/orders/trackOrder.js`: order tracking
  - `features/shop/cart.js`: bag rules
  - `features/documents/pageCountNote.js`: page-count wording
  - `describeServiceRate` in `features/orders/pricing.js`

## Duplicated or unnecessary code removed

| Removed | Why it was safe |
|---|---|
| `BUILT_IN_PRODUCTS` (nine hard-coded products) in the shop code | No longer used after the shop began failing visibly instead of showing built-in prices. The approved products and prices are in `supabase/product-catalogue.sql`, now checked by a test. |
| `serviceRate()` in `App.jsx` | Moved to `pricing.js` as `describeServiceRate` (one place for price wording). |
| Page-count message logic in `App.jsx` | Moved to `pageCountNote.js`. |
| Four copies of the Excel download code (sales, management, inventory, activity log) | Replaced by `downloadWorkbook` in `admin/excelShared.js`. |
| Two copies of `styleHeader` and the repeated navy colour | Now in `excelShared.js`. |
| `isWordPath` in `documents.js` | Not used anywhere. |
| Status lists, the duplicate window and the bucket name written separately in `Admin.jsx`, `duplicates.js`, `App.jsx` | Read from `config/business.js`. |
| `export` on 15 helper names used only inside their own file | Keeps each file's public surface small. |

Searched for use in `src/`, `api/` and `tests/` before each removal.

## Kept on purpose

- The older Sales analytics tab and its Excel export: still reachable and in use. Retire it only if you decide the Management tab replaces it.
- The `/api` cleanup job's own constants: server code is deployed separately, so it keeps its own copy (noted in the config file).

## Tests (`npm test`)

| File | Covers |
|---|---|
| `orders.test.mjs` | printing, copying, form and binding prices; the bag; the saved record; stationery orders send only ids and quantities; database rejection messages; old-database fallback; file upload rules; page-count messages; order tracking |
| `catalogue.test.mjs` | catalogue loading and its error state; product form validation; the nine approved prices in the seed SQL |
| `retention.test.mjs` | which orders' files are deleted, failures, repeat runs, more than 100 files |
| `inventory.test.mjs`, `audit.test.mjs`, `activity-export.test.mjs`, `duplicates.test.mjs` | stock rules and export, activity log, duplicate warning |

These run against stand-in data. They do not test the real Supabase database, real storage or real phone notifications.
