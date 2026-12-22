# Plan: one hook for the address

How the change in [intent.md](intent.md) gets built. Read [docs/CODE_STANDARDS.md](../../CODE_STANDARDS.md) first.

## Steps

1. **Failing tests first.** In each page's test file, a test that picks the filter and types in the table's search inside one `act()` (no render between them), then expects both in `router.state.location.search`: `crm/contacts/contacts.test.tsx`, `crm/products/products.test.tsx`, `billing/bills/bills.test.tsx`, `billing/invoices/invoices.test.tsx` (for `DocumentsPage`). Run them and see each fail with only one of the two kept. The Journal's test from `d2a9c72` stays as it is. `ui/DataTable.test.tsx` already has two sort clicks in one act (its own fix), which guards the move.
2. **The hook.** `ui/address.ts`, `useAddressParams()`: returns the params and `change(edit, options)`. `change` starts from the last query asked for that the page hasn't drawn yet, or from the params when there is none; lets `edit` change a copy; and writes it with `replace: true` and the options given (`flushSync` for `DataTable`). When the page draws a new location, the queries up to the one drawn are dropped; a location nobody asked for (Back, a link) drops them all. The list is one for the whole module, not one per hook: a page and its table each call the hook, and with a list each (the first try) the table still started from the last render and the four page tests still failed. The bookkeeping happens inside `change`, not during render or in an effect, so nothing runs while drawing and Strict Mode's second effect pass can't drop a query still on its way. Unit tests in `ui/address.test.tsx`: changes one after another, two changes from two components before a render, and a change after the address moved somewhere nobody asked for.
3. **Every page on the hook.** `JournalPage` (its `pending` ref and the comment go), `BillsPage`, `DocumentsPage`, `ContactsPage`, `ProductsPage`, `DashboardPage` and `DataTable` (its `latest` and `seen` refs go; `flushSync` stays). No page imports `useSearchParams` any more, and ESLint's `no-restricted-imports` keeps it so: only `ui/address.ts` may (added after the rebase, from the IMPROVE pass after the Journal).
4. **Spec and STATUS.** `interface.md` (URL state, and a decision), `accounting.md` (the Journal's decision points to the shared hook), `testing.md` (the tests), `architecture.md` (`ui/` holds the hook), `docs/STATUS.md`.
5. **`npm run check`** passes in one run, from PowerShell with the `C:\` path.

## Review Focus

- `change` after the address moved elsewhere (Back, a link) starts from the address, not from a query left waiting.
- A render that draws only the first of two queued changes keeps the second as the base (no unit test: React draws two changes made in one act together, so this case is reasoned, not run).
- The list lives in the module, so it outlives a router: a new router's first location is a new object, which drops what's left.
- `DataTable` still applies its changes with `flushSync` (`DataTable.flush.test.tsx`).
- Each new page test failed before the hook (recorded in STATUS).
- No `useSearchParams` left outside `ui/address.ts`, and the lint rule flags `main`'s pages (checked on `ContactsPage`, `DataTable` and `JournalPage`).
