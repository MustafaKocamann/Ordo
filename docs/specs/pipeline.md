# Pipeline

The deals as cards on a board, one column per stage. Part of the [spec](../spec.md); the deals themselves are in [deals.md](deals.md).

## Board

- **Summary bar:** open deals count, total open value, and expected revenue (Σ value × probability of open deals).
- **Columns:** six, in stage order. Each header shows a stage colour dot, the name, the count, the total value and the expected revenue, plus a "+" button that opens the deal form with that stage set.
- **Cards:** deal name, organization, value, probability, close date, and the Late badge when late. An open deal's card also shows its next step as one short line with a calendar icon, coloured by the follow-up's state, or "No next step" in muted text, plus the quiet badge when it applies. Clicking a card opens the deal.
- **Dragging:** cards move with dnd-kit sortable, by mouse and by keyboard (space to lift, arrows to move, space to drop). A card can go anywhere in any column, and the drop place is kept.
- **Updates:** the move is applied to the query cache at once, so cards, column totals and board totals change on drop. Then `POST /move` is sent. If it fails, the cache rolls back and a toast says "Couldn't move the deal. It's back where it was."
- **Layout:** each column scrolls on its own, and the page itself doesn't scroll vertically. Nothing on a card is wider than the card, so no column scrolls sideways.

## Pipeline order

- `POST /api/deals/{id}/move` with `{stage, index}` puts the deal at that index in that column.
- Each company has its own board: a column holds the company's deals in that stage, and positions count within it. The server renumbers the positions of the source column and the target column (0…n−1) in one transaction, touching no other company's deals. At this volume that's cheap and never drifts.
- The move applies the stage-change rules when the stage differs.
- A deal created from a pipeline column goes to the top of that column. A deal created anywhere else goes to the top of its stage's column. [Imported](import.md#accepting) deals go to the top of their stage's column in the file's order, above the deals already there.

## API

| Method and path | Purpose |
| --- | --- |
| `POST /api/deals/{id}/move` | `{stage, index}`; returns the deal and the new order of both columns |

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **The Won and Lost columns show every closed deal.** At this volume (up to about 1,000 deals) that's fine; each column scrolls on its own. A time filter for closed columns is for later.
