# Intent: first-look contrast

## Problem

Two things on the screens a newcomer sees first fall short of the visual design's own rules.

1. **Lost's funnel style** (`STAGE_STYLE.lost` in `ui/badges.tsx`) is Midnight text on Raspberry, about 3.3:1, under the 4.5:1 every other text pair reaches. It was kept from light mode when dark mode came, and `contrast.test.ts` lists it as its one known exception (`KNOWN_EXCEPTIONS`). `visual-design.md` says it "needs its own change". This is that change. Looking at it showed the pair is never drawn today: the funnel runs from New to Won (`FUNNEL_STAGES` in `backend/ordo/crm/dashboard.py`), and the pipeline and the stage badge use only Lost's dot and chip. So it's a latent pair, fixed so that it's right whenever Lost is drawn on a fill, and so the test has no exception left to carry.
2. **The hover highlight of the bar charts has a light frame in dark mode.** On Profit and loss and the Balance sheet, `cursor={{ fill: c.mistTint }}` is given to Recharts' tooltip, and Recharts fills in its own default stroke, `#ccc`, which is no token of Ordo's. On the Balance sheet that draws a light grey outline round the dark band behind the hovered bar; on Profit and loss, a composed chart whose cursor is a line, it draws a light grey line. On black panels both stand out like a border. The tooltip boxes themselves have no border (measured: their edge goes from the panel straight to `tooltip`). The dashboard's won-and-lost chart passes the same `cursor={{ fill }}` and has the same outline, so it's fixed too: one cause, and on the first-look screen.

3. **The won-and-lost tooltip's rows** (added 30 Dec 2026, on the person's word, after `ui-check`): in light mode Won is Sea Green on white (≈1.9:1) and Lost Raspberry (≈3.6:1), Lost comes first though the legend has Won first, and there's a space before the colon (dark mode's U3).

## Outcome

- Lost's funnel style reaches 4.5:1 in both modes, and `KNOWN_EXCEPTIONS` is gone from `contrast.test.ts`. It uses `raspberry-deep` with white text, the way Qualified uses `cerulean-deep` with white (≈5.7:1), so the fill is still the same in both modes. Nothing on screen changes from this, since no Lost band is drawn.
- Every chart's hover highlight takes its colours from `tokens.ts` for the current mode: a band in `mist-tint` with no outline (Balance sheet, won and lost), and a line in `grid` (Profit and loss, as the revenue chart and a ledger already do). Nothing of Recharts' default `#ccc` is left.
- The won-and-lost tooltip's rows are in `ink` in both modes, Won first, written "Won: 2".
- Each fix comes with a test that fails before it.
- Light mode loses the `#ccc` outline too, and its won-and-lost rows change: the light-unchanged baseline that shows a hovered bar chart (`tooltip-won-lost.png`) is remade on Windows and on Linux, and only its highlight's outline and its tooltip's rows differ.

## Left out

- Any other colour or chart change. Billing figures on the dashboard are the next change, on their own branch.

## Area files it touches

- `docs/specs/visual-design.md`: the known exception goes, `raspberry-deep` gains Lost in the funnel, and the charts' hover highlight is described.
- `docs/specs/testing.md`: the light-unchanged baselines' history, and the new end-to-end check.
- `docs/specs/pipeline.md` and `docs/specs/dashboard.md`: read; the board uses only Lost's dot and the funnel has no Lost band, so neither changes.
