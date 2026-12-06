# Configuration guide: where to change things

Nothing here needs a developer except the rows marked "code". After any code change, run `npm test` and `npm run build`, then deploy.

## Prices

| What | Where | How |
|---|---|---|
| Stationery product price (pens, books, calculators, files) | Admin page > Inventory tab > Edit product | Takes effect at once. Old orders keep the price they were bought at. Every change is logged in the Activity log. |
| Printing, photocopying, forms and binding prices | Supabase > Table Editor > `price_list` > `price` column (keys: `print_bw`, `print_colour`, `copy`, `form_page`, `binding`) | Or run `update public.price_list set price = 150 where key = 'print_bw';` The site reads the new price on the next page load. |
| The fallback printing prices shown if `price_list` cannot be read | code: `src/config/business.js` > `DEFAULT_PRICES` | Keep in step with the table above. |

The database calculates the real total for every order, so a price changed only in the code never changes what customers are charged.

## Products

| What | Where |
|---|---|
| Add, rename, describe, categorise a product | Admin > Inventory > Add product / Edit |
| Photo | Admin > Inventory > Edit > Image. This is a web address (`https://...`) of the picture, or a path starting with `/`. Uploading a picture file is not built yet. |
| Hide a product from customers | Admin > Inventory > Deactivate (customers see active products only) |
| Stock, restock alert level, stock tracking on or off | Admin > Inventory |
| Add or remove a stock item at the start | The nine approved products are inserted once by `supabase/product-catalogue.sql`. Later changes are made in the Inventory tab, not in that file. |

If the product list cannot be loaded, customers see a message and a "Try again" button instead of old prices.

## Website wording and branding

| What | Where |
|---|---|
| Shop name, tagline, top announcement, logo | `src/config/business.js` > `SHOP` |
| The four service cards (title and description) | `src/config/business.js` > `SERVICE_CARDS` |
| Other text (hero, steps, footer) | `src/App.jsx` |
| Colours and layout | `src/styles.css` |

## Orders and documents

| What | Where |
|---|---|
| Order types, paper sizes, colour modes | `src/config/business.js` (`ORDER_TYPES`, `PAPER_SIZES`, `COLOUR_MODES`). Adding a new order type also needs a pricing rule in `src/features/orders/pricing.js` and in `supabase/pricing-and-analytics.sql`. |
| Largest number of pages or copies per order | `src/config/business.js` (`MAX_PAGES`, `MAX_COPIES`) and the same limits in the SQL file |
| Allowed document types and the 20 MB size limit | `src/config/business.js` (`DOCUMENT_TYPES`, `MAX_DOCUMENT_BYTES`) and the `print-jobs` bucket settings in Supabase |
| Order statuses and which can be printed | `src/config/business.js` (`ORDER_STATUSES`, `PRINTABLE_STATUSES`). The database also checks status names (`supabase/printing-hardening.sql`). |
| Window for "possible duplicate order" warning | `src/config/business.js` > `DUPLICATE_WINDOW_MINUTES` |

## Document retention (deleting customer files)

| What | Where |
|---|---|
| How long files are kept after printing (48 hours) | `api/_retention.js` > `RETENTION_HOURS`. The text "48 hours" is also shown in the admin pages. |
| Which statuses count as printed | `api/_retention.js` > `ELIGIBLE_STATUSES` |
| How often it runs | `vercel.json` > `crons` > `schedule` (daily; faster needs a paid Vercel plan) |
| Secrets | Vercel project settings: `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`. Never put these in the code. |

## Notifications

See `docs/order-push-notifications.md`. The wording of customer messages is in `supabase/functions/_shared/customer-notify.ts` (copied into each function; a test checks the copies match).

## Admin access

Admins are the users listed in the `stationery_admins` table (see `supabase/seed-admin.sql`). Public sign-up must stay off.
