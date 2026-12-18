# Plan: products

How [intent.md](intent.md) gets built. The spec is written first; where this plan and the spec disagree after that, the spec wins and the plan is the one to fix.

Products sit in the sales CRM, next to organizations: `backend/ordo/crm/products.py` and `frontend/src/crm/products/`. They follow the organizations' shape, the closest one: a name kept unique by a `name_key`, no links to other records.

## Steps

1. **Spec.** Create `docs/specs/products.md` and update the files the intent names. Commit it on its own.
2. **Table and migration.** `products` in `crm/tables.py`: `name`, `name_key` (unique), `description`, `unit_price_cents` (BigInteger), `archived` (Integer, 0 or 1), and the usual stamps. `migrations/versions/0002_products.py` makes it and closes it to the Data API, as `0001` does for its tables. `test_migrations.py` already checks that the migrations match `metadata` and that every table has row level security.
3. **Backend.** `crm/products.py`: `ProductIn` (the deal value's money rules, reused from `deals.py`), the list, read, create, update and delete routes, the name check. Registered in `crm/__init__.py`. The messages go in `shared/cases.json` with their rule cases, and in `tr.json`. Tests in `backend/tests/test_products.py`, the rule cases through `check_rule`.
4. **Sample data.** A fixed catalogue in `seed.py`, written after the other records, without drawing from the random generator, so every other sample record stays the same. `test_seed.py` counts it.
5. **Frontend.** `crm/products/`: `api.ts` (types, queries, Zod schema), `ProductsPage.tsx` (the table and the Active, Archived and All filter in `?show=`), `ProductPage.tsx`, `ProductForm.tsx`, tests. `price()` in `format.ts`, with its cases in `shared/cases.json`. The sidebar item, the routes, `products` in `DataTable`'s texts, `cases.test.ts`, the Turkish catalog.
6. **End to end.** `e2e/products.spec.ts`: add, search, edit, archive, see it under Archived, make it active, delete. The Turkish walk and the console check open the new screens. The light-mode baselines change with the sidebar's new item: remake them on Windows and look at each one.
7. **Check and record.** `npm run check`, `ui-check` on the new screens, `docs/STATUS.md`.

## Review Focus

1. **Rules in step.** The Zod schema and `ProductIn` refuse the same values with the same messages, and every case is in `shared/cases.json`. A price uses the same money rules and maximum as a deal's value.
2. **Prices in cents.** The price goes over the wire as integer cents, is parsed from the form without floating-point drift, and is shown with its cents in both languages.
3. **Archiving.** Archived products are out of the default view and in Archived and All; the counts and the empty states are right for each filter; the filter is in the address.
4. **The migration.** `0002` keeps existing data, matches `metadata`, and turns row level security on for `products`.
5. **The sample data.** Adding the catalogue changes none of the existing sample records, so the dashboard and the baselines move only where the sidebar does.
6. **The spec matches the code**, and the diff holds only this change.
