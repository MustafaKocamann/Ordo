# Plan: a control that's working keeps its focus, and lint says so

From [intent.md](intent.md). Each step is its own commit, after its checks pass.

## Steps

1. **The deal page's stage select.**
   - A test in `DealPage`'s tests, written first: it changes the stage by keyboard, with the move held, and checks the select isn't `disabled` (it is on today's code) and keeps its focus. It also checks that a second change while saving sends no second move.
   - Fix: `aria-disabled={moving || undefined}` in place of `disabled={moving}`. `changeStage` already returns while `moving`, and the select's value stays the deal's stage, so the second change shows nothing.
   - End to end: in Chrome, choose a stage on a deal's page by keyboard and check the focus is still on the select once the move has saved. Run it on the old code first, to see it fail.
2. **The rule.**
   - Add the `no-restricted-syntax` entry, `JSXAttribute[name.name='disabled']`, to `frontend/eslint.config.js`, with its message and a comment giving the reason and the four misses.
   - Run `npm run lint` and sort every place it names:
     - Copilot's Confirm and Cancel become `aria-disabled`; the card's tests must still pass;
     - each control that's off before use keeps `disabled`, with an `eslint-disable-next-line no-restricted-syntax -- <reason>`.
   - Check the rule catches both a native element and a component prop: lint fails with `disabled={busy}` added to a button and to a `Combobox`, which is then taken out again.
3. **The spec and the review:**
   - `interface.md`: Keyboard and focus, and a Decision;
   - `testing.md`: the lint list;
   - REVIEW.md's Keyboard item, saying lint covers a disabled control and the review checks only a button that goes away.
4. **Checks:** `npm run check`, then STATUS.

## Review Focus

- The rule's selector catches a `disabled` prop on a component as well as on a native element. Lint fails on each, and only a disable comment with a reason lets it through.
- Each disable comment's reason is true: the control is off before anyone presses it, and pressing it never turns it off while it has focus. The one exception, Import turning off after a 409, sends focus to the Preview heading.
- The stage select: a change while a move saves sends nothing, and the select shows the deal's stage after a failed move.
- The end-to-end test fails on the old code in Chrome, since the unit test can't see focus being lost.
- Copilot's Confirm and Cancel: a press while running does nothing, and focus still goes to the card's heading.
