# Phase 22 — Architecture audit

**Audit date:** 2026-12-06  
**Audited branch:** `main`  
**Audited commit:** `dba78725eae114554de01ee9388e2b2a760b1e03` (Performance Phase 21)

## Executive summary

The repository has a meaningful modular structure already. UI components are grouped by domain under `src/components/`, shared business rules and data transformations live in `src/lib/`, configuration is separated under `src/config/`, and there are focused Node tests under `tests/`. The existing `docs/HUMAN-MAINTENANCE.md` accurately describes much of this architecture.

The main remaining maintainability risk is not a lack of folders. It is that a few large workflow coordinators still own too many responsibilities. The next phases should make small, tested extractions rather than perform another broad restructure.

## Findings

### 1. Large workflow coordinators — high priority

- `src/App.jsx` is approximately 19 KB and coordinates storefront state, cart interactions, checkout validation, document uploads, order submission, order tracking and page composition.
- `src/Admin.jsx` is approximately 16 KB and coordinates authentication, order loading/status updates, printer-agent communication, PDF viewing and batch printing, alongside admin page composition.
- `src/DocumentStudio.jsx` is approximately 7 KB and combines editor state, group-student handling, PDF construction and UI composition.

These files are not automatically defective, but they are natural places for future changes to become risky. Extract only stable responsibilities with tests and preserve existing behavior.

### 2. Domain organization — good foundation

The current structure includes separate component areas for admin, checkout, documents, inventory, layout, shop and storefront. Shared modules cover pricing, catalogue operations, document validation, analytics, management, inventory, audit, exports, Supabase access and push notifications.

Do not create a new parallel architecture or move files merely for naming consistency. Prefer the existing domain boundaries.

### 3. Business rules — partly separated

- Service pricing and quote calculations are in `src/lib/pricing.js`.
- Product/cart mapping and catalogue loading are in `src/lib/catalogue.js`.
- Upload validation, storage paths and page counting are in `src/lib/documents.js`.
- Cover defaults and group-size constraints are in `src/config/document.js`.

However, PDF drawing and generation still live inside the React `DocumentStudio` component. Checkout and order persistence orchestration remain in `App.jsx`. These are candidates for careful extraction in Phase 23/24, not immediate changes in this audit.

### 4. Automated tests — useful but narrow

The repository currently has five Node test files:
- `analytics.test.js`
- `catalogue.test.js`
- `document-config.test.js`
- `documents.test.js`
- `pricing.test.js`

This is a good start for pure functions. The inspected test inventory does not show component, checkout workflow, admin workflow, Supabase integration, or end-to-end browser tests. The critical customer/admin paths therefore still need a deliberate verification plan in Phase 25.

### 5. External integrations need real-environment checks

A successful static build or unit test cannot prove that Supabase policies/storage, push notification delivery, Vercel retention scheduling, or the Windows print agent work in production. The existing maintenance guide correctly calls out these manual checks. Do not treat them as verified by this repository inspection.

### 6. Configuration and operational boundaries

The browser Supabase client reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the build environment. Keep service-role credentials server-side and never commit environment files. SQL migrations and RLS policies need separate review; frontend refactoring must not silently change database behavior.

## Recommended work, in order

| Priority | Area | Recommendation |
|---|---|---|
| High | `App.jsx` | Map and isolate checkout/order submission responsibilities with regression tests |
| High | `Admin.jsx` | Map and isolate print-agent/order workflow responsibilities with regression tests |
| Medium | `DocumentStudio.jsx` | Move PDF construction into a pure/service module while keeping the editor UI unchanged |
| High | Test coverage | Add tests around extracted workflow logic and a repeatable manual customer/admin checklist |
| Medium | Documentation | Keep the architecture map and operational checklist synchronized with actual code |

## Phase 22 conclusion

**Architecture status: good foundation, with several large orchestration files remaining.**

No application code, database schema, secrets, business rules, or deployment settings were changed during this audit. This phase is a read-only assessment plus this report. No production build, live integration test, or Vercel deployment was run as part of the audit.

Proceed to Phase 23 only with focused, low-risk cleanup backed by tests. Do not rewrite `App.jsx` or `Admin.jsx` wholesale.
