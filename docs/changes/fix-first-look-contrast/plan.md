# Plan: first-look contrast

The intent is in [intent.md](intent.md). Two small fixes, each with a test that fails first, then the baselines, the check and the review.

## Steps

1. **Lost on a fill.** Take `KNOWN_EXCEPTIONS` out of `frontend/src/ui/contrast.test.ts`, so "every stage's funnel band" expects no low pair, and see it fail on `lost: midnight on raspberry`. Then `STAGE_STYLE.lost` in `ui/badges.tsx` takes `FIXED.raspberryDeep` with `FIXED.white` (≈5.7:1), as Qualified takes `ceruleanDeep`. Lost's dot, chip and bar (`STAGE_BAR`) keep Raspberry. The funnel draws New to Won only, so nothing on screen changes. Commit.
2. **The charts' hover highlight.** A new test in `e2e/theme.spec.ts`, in light and in dark mode: hover the revenue, won-and-lost, Profit and loss, Balance sheet and Cash ledger charts and read `.recharts-tooltip-cursor`'s `fill` and `stroke`. A line must be in `grid`, a band in `mist-tint` with `stroke="none"`. It fails first on won and lost, Profit and loss and the Balance sheet, with `#ccc`. Then:
   - won and lost (`crm/dashboard/charts.tsx`) and the Balance sheet (`accounting/BalanceSheetChart.tsx`): `cursor={{ fill: c.mistTint, stroke: "none" }}`;
   - Profit and loss (`accounting/ProfitLossChart.tsx`), a composed chart whose cursor is a line: `cursor={{ stroke: c.grid }}`, as the revenue chart and a ledger have.
3. **Light mode.** Run `light-unchanged.spec.ts`: only `tooltip-won-lost.png` should differ, by the band's outline. Remake it on Windows (`--update-snapshots` on that test), check the diff by eye, commit with step 2, then `npm run baselines:linux` from that commit and commit the Linux shot. The other shots must still match on both.
3b. **The tooltip's rows** (added after `ui-check`). A test in `e2e/theme.spec.ts` reads the won-and-lost tooltip's rows in light, dark and Turkish, and fails first. Then `itemStyle` is `ink` in both modes, `itemSorter` puts Won first and `separator` is ": ". Remake `tooltip-won-lost.png` again, on Windows and then Linux.
4. **The spec.** `visual-design.md`: `raspberry-deep` gains Lost on a fill, the known exception goes, the charts' highlight is described, and a decision for Lost. `testing.md`: the Theme suite's new check and the baselines' history. In the same commits as the code.
5. **Checks and eyes.** `ui-check` on the dashboard, Profit and loss and the Balance sheet, in both themes and both languages, hovering each chart. Then `npm run check` in full, and the result in `docs/STATUS.md`.
6. **After the person pushes.** Read CI with `gh run list --branch fix/first-look-contrast --limit 1`, run the `reviewer`, fix what it finds, and follow `docs/IMPROVE.md`.

## Review Focus

- **No exception is left in `contrast.test.ts`.** Breaking `STAGE_STYLE.lost` back to Midnight on Raspberry must fail "every stage's funnel band uses … and its text reaches 4.5:1".
- **Every chart's hover highlight is in tokens.** Dropping `stroke: "none"` from either band, or the stroke from Profit and loss's line, must fail the Theme suite's highlight test in both modes. A chart with a `<Tooltip>` that isn't in its `HOVERS` list goes unchecked: is any missing (Aged balances' bars draw their own tooltip and no Recharts cursor)?
- **Light mode moved only where it should.** Only `tooltip-won-lost.png` changed, on Windows and on Linux, and only by the band's outline and the tooltip's rows.
- **The tooltip's rows.** Dropping `itemStyle`, `itemSorter` or `separator` must fail the Theme suite's rows test.
- **The spec matches the code.** `visual-design.md`'s token table, its "Fills that carry text" paragraph, the charts' bullet and the new decision, and `testing.md`'s Theme suite.
