# Intent: where focus goes after a delete

Branch `fix/confirm-delete-focus`, built on `docs/improve-companies`.

## The problem

When a delete or a removal succeeds, the button that opened the confirm dialog is gone, so the dialog can't send focus back to it. `ConfirmDelete` leaves the choice to its caller, and nothing makes the caller choose. A caller that forgets leaves focus on the page's body: a keyboard user has to start again from the top, and a screen reader says nothing.

The review has caught a button that disappears and drops focus three times, and each time it was found by hand:

- billing: the status actions (I7);
- Copilot: Confirm and Cancel on a card (I1);
- companies: Remove member (I2).

The rule is written in `docs/REVIEW.md` (the Keyboard item) and in `docs/specs/interface.md` (Keyboard and focus), but nothing checks it. The IMPROVE pass after companies said so in `docs/STATUS.md` and gave the person two options. The person chose the first: a required prop.

Today the 14 callers do one of four things, each in its own way:

| Callers | After the delete |
| --- | --- |
| The record pages: bill, quote and invoice, contact, deal, organization, product | They open their list, and the list's heading takes focus as after any route change |
| The list pages: bills, quotes and invoices, contacts, deals, organizations, products | `DataTable` sends focus to the next row, or to the search box once the table is empty. It polls until the dialog has gone |
| The timeline | It focuses Log activity after a 50 ms timer |
| Company settings | It focuses the next member's Remove, else the one before, else the Members heading, from its own effect |

## The outcome

- `ConfirmDelete` takes a required prop that says where focus goes after a delete succeeds. TypeScript rejects a caller without it, so a new caller can't forget.
- `ConfirmDelete` moves the focus itself, once the dialog has closed, so the callers no longer need their own timers, polling or effects for it. A caller that opens another page says so, and the new page's heading takes focus as it does now.
- If the place it was told to focus has gone too, focus goes to the page's heading, never to the body.
- What the person sees and hears doesn't change: each screen sends focus to the same place as today.
- Each of the 14 callers has a test that deletes by keyboard and checks where focus went. A unit test of `ConfirmDelete` covers the fallback to the heading.
- The rule is then a check: REVIEW.md's Keyboard item says the prop enforces it, and `docs/specs/interface.md` says where focus goes after a delete on each kind of screen, not only in a table.

## What's left out

- The second option, a development-only console error when focus falls to the body, which the e2e fixture would catch. It would cover any button that disappears, not only deletes, but it needs a watcher on every page. It can follow if a fourth case turns up outside `ConfirmDelete`.
- Other buttons that disappear once pressed, such as billing's status actions and Copilot's cards. They were fixed and tested in their own changes.
- Where focus goes after a delete on any screen. No screen changes its target here.
- The other open findings from the companies review (M1 to M5, U2 to U7).

## Area files this touches

- `docs/specs/interface.md`: Keyboard and focus, the "After an action" list, and a decision for the prop.
- `docs/specs/testing.md`, if a test file or walk is added.
- `docs/REVIEW.md`: the Keyboard item in the checklist.
- `docs/STATUS.md`: the work itself, and the IMPROVE pass's open proposal, which this closes.
