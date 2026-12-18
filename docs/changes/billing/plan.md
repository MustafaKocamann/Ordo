# Plan: billing

How [intent.md](intent.md) gets built. The spec is written first; where this plan and the spec disagree after that, the spec wins and the plan is the one to fix.

Billing is a new business area, as [architecture.md](../../specs/architecture.md) sets out for one: `backend/ordo/billing/` and `frontend/src/billing/`, with its own tables, routes and screens, and sidebar entries. Nothing in `crm/` moves.

## Steps

1. **Spec.** `docs/specs/billing.md`, and the files the intent names.
2. **Tables and migration.** `billing/tables.py`: `quotes`, `quote_lines`, `invoices`, `invoice_lines`, `bills`. `migrations/versions/0003_billing.py` makes them and turns row level security on. `db.upgrade` and the migrations' `env.py` import the new tables too.
3. **Backend.** `billing/documents.py` holds what quotes and invoices share: the line model, the dates, the links to an organization and contact, the next number, saving and reading lines. `quotes.py`, `invoices.py` and `bills.py` hold each one's model, status changes and routes. Registered in `main.py`. Messages in `shared/cases.json` with their rule cases, and in `tr.json`. Tests in `backend/tests/test_quotes.py`, `test_invoices.py` and `test_bills.py`.
4. **Organization delete.** The delete impact counts the organization's quotes and invoices, and the dialog says they're kept.
5. **Sample data.** A fixed set of quotes, invoices and bills in `seed.py`, written after the other records without drawing from the random generator.
6. **Frontend.** `billing/documents/` (the shared editor, the line items, the leave guard, the PDF document and preview), `billing/quotes/`, `billing/invoices/`, `billing/bills/`, each with `api.ts`, its list and its page, and tests. The sidebar items, routes, `DataTable` texts, `cases.test.ts`, the Turkish catalog. The PDF module is loaded only when a quote or invoice opens.
7. **End to end.** `e2e/billing.spec.ts`: a quote from a product, saved, sent, downloaded, copied, declined; an accepted quote invoiced and paid; a bill added, filtered, paid and deleted. The Turkish walk and the console check open the new screens. The light-mode baselines change with the sidebar: remake them on Windows and look at each one.
8. **Check and record.** `npm run check`, a look at the new screens, `docs/STATUS.md`.

## Review Focus

1. **Rules in step.** Every Zod schema and its Pydantic model refuse the same values with the same messages, and every case is in `shared/cases.json`. Amounts use the deal value's money rules.
2. **Statuses.** Only drafts change; each action is refused from the wrong status with its message; a quote is invoiced only once; expired and overdue come from today and aren't stored; the counts under each filter are right.
3. **Totals in cents.** Line amounts and totals are integer cents on both sides, with the same $100 billion limit, and the PDF shows the same figures as the page.
4. **The PDF.** It shows Turkish letters, matches the preview, and its file is named after the document's number. The library loads only on the quote and invoice pages.
5. **The migration.** `0003` keeps existing data, matches `metadata`, and turns row level security on for every new table.
6. **The sample data.** It changes none of the existing sample records, so the dashboard and the baselines move only where the sidebar does.
7. **The spec matches the code**, and the diff holds only this change.
