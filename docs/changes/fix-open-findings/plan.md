# Plan: the review log's open findings worth fixing

Each step starts with a test that fails on the code as it is, and ends with a commit that brings the code, its test and the area file together.

1. **No refetch after a delete.** A helper beside `refreshAll` in `api.ts` leaves a deleted record's page: it navigates to the list first, then removes the record's queries and its timeline's, and refreshes everything else, so no observer of the deleted record is left to fetch. The six pages call it. Test first: a page test that deletes a deal and counts the requests after the `DELETE` (none for `/deals/<id>` or its activities); then the same through the end-to-end console check on one record page. `interface.md`'s Deleting.
2. **A ledger before the year 1000.** `_month_name` writes four digits; `OnQuery` refuses a date before 1000-01-01 with "Choose a date". Test first: `?on=0999-05-01` is a 422, and `?on=1000-03-01`'s month ends start at `0999-04`. `accounting.md`.
3. **The won-and-lost tooltip.** Won before Lost and "Won: 2". Test first in `charts.test.tsx`. `dashboard.md`.
4. **The toaster's label.** `containerAriaLabel` from the catalog, in both languages. Test first: the region's label in Turkish. `languages.md`, and the catalog.
5. **Copilot's Try again.** No Try again for `copilot_too_long`. Test first in `CopilotPanel.test.tsx`. `copilot.md`.
6. **The log.** Mark each finding the intent lists as fixed or settled, with its commit or its reason, in its own entry. Record the change in `docs/STATUS.md`.
7. `npm run check`, then `ui-check` on one record page's delete and on the dashboard's tooltip in Turkish only.

## Review Focus

1. After a delete on each of the six record pages, no request for the deleted record or its timeline, and the list it lands on is fresh.
2. The helper's order: navigate, then remove, then refresh; a test that would fail with the old order.
3. The ledger's 422 and four-digit months, and nothing else in `reports.py` changed.
4. The tooltip, the toaster's label and Copilot's error block, in both languages.
5. Every finding the intent lists is marked in REVIEW.md, and none it leaves out.
