# Plan: where focus goes after a delete

Intent: [intent.md](intent.md), agreed on 27 Dec 2026.

## The prop

```ts
focusAfterDelete: "new page" | (() => HTMLElement | null);
```

- `"new page"`: the caller opens another page in `onConfirm`. `ConfirmDelete` does nothing more: the route change focuses the new page's heading (`ui/focusHeading.ts`), as it does today.
- A function: once the dialog has gone, `ConfirmDelete` asks the function for the element every 30 ms until it returns one that's on the page, and focuses it. `null` means "not ready yet": the deleted row is still drawn, because the refreshed list hasn't been drawn yet. After 60 tries (about 1.8 s) it focuses the page's heading (`main h1`). It stops early if focus has moved off the body meanwhile (the person did something).
- The waiting lives in one small function, `focusWhenReady(target)`, in `ui/focusAfterDelete.ts`, so it can be tested with fake timers. It isn't tied to the component, which has unmounted by then: the callers draw `ConfirmDelete` only while something is being deleted.
- Cancel and Esc are as today: focus goes back to the button that opened the dialog.

## Steps

1. **`ConfirmDelete` and `focusWhenReady`.** Write the tests first in `ui/ConfirmDelete.test.tsx` and a new `ui/focusAfterDelete.test.ts`:
   - a function's element gets focus after a delete;
   - `null`, then an element: it waits for the element;
   - nothing by the last try: the heading gets focus;
   - `"new page"`: focus isn't moved;
   - focus moved by the person while waiting: it stays there;
   - Cancel: focus goes back to the opener, as before.
   Then add the required prop and `focusWhenReady`. `tsc` then names every caller without it.
2. **`DataTable`.** `onDelete(row, done)` becomes `onDelete(row, focusAfter)`, where `focusAfter` is the function to hand to `ConfirmDelete`: `null` while the deleted row's link is still drawn, then the link now at the same place, the one before it if that was the last row, or the search box once the table is empty. Its own `pendingFocus` ref and its effect with polling go. Update `ui/DataTable.test.tsx`.
3. **The six list pages** (bills, quotes and invoices, contacts, deals, organizations, products) keep `{ row, focusAfter }` and pass `focusAfter` to `ConfirmDelete`. They no longer call `done()` in `onConfirm`.
4. **The six record pages** (bill, quote and invoice, contact, deal, organization, product) pass `"new page"`.
5. **The timeline** passes `() => logButton.current` and drops its 50 ms timer.
6. **Company settings** works out the next member from the list before the removal (the next one, else the one before, else the Members heading), and passes a function that returns `null` while the removed member's row is still drawn, then that member's Remove or the heading. Its `focusAfter` ref and effect go.
7. **Tests of each caller.** A `confirmDeleteByKeyboard()` helper in `crm/testing.tsx` tabs to Delete (or Remove) in the open dialog and presses Enter. Each existing delete test in `bills`, `quotes`, `contacts`, `deals`, `organizations` and `products` uses it and checks where focus went: the list's heading after a record page's delete, and the next row's link after a list's delete. The quotes tests cover `DocumentPage` and `DocumentsPage` for invoices too, as they're the same components. New: a timeline test (delete an activity on a deal page by keyboard; Log activity has focus). The company tests already check focus after Remove; they move to the helper. Each new or changed check is first run against the old code where it can fail there, and I record which did.
8. **The end-to-end keyboard walk** already checks the companies Remove. Nothing changes there unless a step above turns up a gap.
9. **Docs**, in the same commits as the code they describe:
   - `docs/specs/interface.md`: "After an action" says where focus goes after a delete on each kind of screen (a table, a record page, the timeline, the members list), and that it falls back to the heading. A decision: "`ConfirmDelete` asks where focus goes", with why (three misses, now a type error).
   - `docs/REVIEW.md`: the Keyboard item says the prop makes the rule a check for deletes, and a reviewer still checks other buttons that disappear.
   - `docs/STATUS.md`: the work, and the IMPROVE proposal marked as done.
   - `docs/specs/testing.md`: the helper and the new timeline test.
10. **`npm run check`**, from PowerShell. Then the person pushes, and CI's result goes into REVIEW.md and STATUS.md. Review by the `reviewer` subagent, then `docs/IMPROVE.md`.

## Risks

- **Timing.** After `onConfirm`, the refreshed list may be drawn a little after the dialog closes. The `null`-until-ready rule covers that, as `DataTable`'s polling did. A row's link is keyed by the record's id, so a deleted row's link leaves the page rather than being reused for the next record.
- **A record page that doesn't navigate.** `"new page"` trusts the caller to open a page. Each record page's test checks the list's heading has focus, so a page that stops navigating fails its test.

## Review Focus

- Every one of the 14 callers passes `focusAfterDelete`, and none still moves focus on its own (no leftover timers, effects or refs for it).
- `focusWhenReady`: it can't focus the deleted row's link, it stops when the person moves focus, and it always ends (on an element, on the heading, or when the person moved focus).
- `DataTable` after a delete: the next row, the one before when the last row went, and the search box when none are left, as the spec says today.
- The company settings removal still focuses the next member, the one before, or the Members heading.
- Each caller's test confirms by keyboard and checks where focus went, and the check could fail.
- The spec's "After an action" and the decision match what the code does.
