# Intent: filters kept in the address never drop each other

## Problem

Every list keeps its search, sort and filter in the address, through React Router's `setSearchParams`. Its function form hands the function the params of the **last render**, not the address the last change asked for. So two changes made before the page redraws keep only the second: the first is lost without a word.

The full end-to-end run on a busy machine (22 Dec 2026) caught it on the Journal: a To picked before the page had drawn the From dropped the From. `feat/journal` fixed that page alone (`d2a9c72`), and `DataTable` had its own fix for two quick sort clicks. The same gap is still open between a page's filter and its table: on Contacts, Products, Bills, Quotes and Invoices, choosing a filter and typing in the search before the page redraws keeps only one of them, because the page and the table each start from the last render. The dashboard's period has the same code, with one filter.

## Outcome

- One hook, in `frontend/src/ui/`, that every page and `DataTable` use to change the address. Each change starts from the last change asked for until the address shows it; once the address shows something else (Back, a link), it starts from the address again.
- The Journal's local fix and `DataTable`'s own refs are gone; the dashboard uses the hook too.
- A test for each page that has two filters makes both changes with no render between them and expects both in the address: Contacts, Products, Bills, Quotes and Invoices (one page, `DocumentsPage`), and the Journal (its test stays). Each new one fails before the hook is in.
- The decision is recorded in the area files: [interface.md](../../specs/interface.md) (URL state and Decisions), [accounting.md](../../specs/accounting.md) (the Journal's decision points to it), [testing.md](../../specs/testing.md) (the tests) and [architecture.md](../../specs/architecture.md) (what `ui/` holds).

## Left out

- What the address holds, its names and defaults: nothing a person sees changes.
- Whether a change is applied at once (`flushSync`): `DataTable` keeps it, the pages keep the default.
- The other places that navigate (links, forms, Copilot).

## Base

Branched from `feat/journal` (`d2a9c72`), which is not merged yet: the Journal's fix this replaces lives only there. Once `feat/journal` is merged into `main`, this branch is rebased onto `main` before it is pushed.
