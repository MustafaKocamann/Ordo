# Intent: a control that's working keeps its focus, and lint says so

Branch `fix/busy-controls`, from `docs/improve-import`. The person chose this, the first of the IMPROVE pass's three options in `docs/STATUS.md`, on 27 Dec 2026, and agreed this intent the same day.

## The problem

`docs/REVIEW.md`'s Keyboard item says a button that disappears or is disabled once it's pressed hands the focus on, and a test presses it by keyboard and checks where focus went. It has been missed four times, two kinds of mistake:

- **A button that disappears:** billing's status actions, Copilot's Confirm and Cancel, and companies' Remove member. `ConfirmDelete`'s required `focusAfterDelete` now covers deletes. Any other button that goes away is still left to the review.
- **A control that turns `disabled` while it works:** the import's Read the data and Import. In Chrome, focus falls to the page. Unit tests run in jsdom, which doesn't move focus off a disabled element, so a keyboard test there passes on the broken code.

The second kind is the one a tool can see, since it's written in the code as an attribute. Ordo's own controls already show the right way. Save, Delete, sign-in, the billing actions and now the import's buttons use `aria-disabled` while busy: they keep their focus and ignore another press (`interface.md`, Forms). Nothing checks it, though, and two places still use `disabled` while working:

- **The deal page's "Move to stage" select** (`DealPage.tsx`) is `disabled={moving}` while the move saves. Choosing a stage by keyboard leaves focus on the page. This is a bug.
- **Copilot's Confirm and Cancel** (`ChangeCard.tsx`) are `disabled` while running. They don't lose focus, since the card sends it to its heading on every change of state. They don't follow the rule either, though.

## The outcome

- **Every `disabled` needs a reason.** An ESLint `no-restricted-syntax` rule errors on any JSX `disabled` attribute, on a native element or a component's prop alike, so a busy state passed through a component is caught too. Its message says: while a control works, use `aria-disabled` and ignore a press; a control that's off before anyone presses it may keep `disabled`, with an `eslint-disable-next-line` saying why. The rule runs in `npm run lint`, so the pre-commit hook and CI catch it.
- **The places that are off before use keep `disabled`, each with its reason:**
  - Import with nothing to add; after a 409 it may turn off while focused, so focus goes to the Preview heading;
  - a line's Remove when it's the only line;
  - a quote's or invoice's fields once it can't be edited;
  - the contact or deal combobox, off until an organization is chosen (the deal, activity and document forms, and `ui/fields.tsx`, which passes the prop on).
- **The stage select keeps its focus while a move saves.** It uses `aria-disabled`, and a change while one is saving is ignored, as the code already does. A unit test checks the select is never `disabled` while a move saves, which fails on today's code, and that it keeps its focus after a move by keyboard. An end-to-end test does the same in Chrome, where the focus is really lost.
- **Confirm and Cancel use `aria-disabled` while running,** and a press then does nothing. The card's tests still pass, with focus on its heading.
- **The spec and the review say it:**
  - `interface.md`: Keyboard and focus, and a Decision;
  - `testing.md`: the lint rule;
  - REVIEW.md's Keyboard item: lint now covers a disabled control, so the review checks by hand only a button that goes away.

## Left out

- **A focus watcher in development** (option 2), for buttons that go away. It would catch them only on paths an end-to-end test walks, and every page would need one.
- **A disabled look for `.btn`** (open in STATUS). It's a visual question of its own. The import's button keeps its own dimming.
- The backend and other projects.

## Area files

`docs/specs/interface.md` and `docs/specs/testing.md`. Also `docs/REVIEW.md` (the Keyboard item).
