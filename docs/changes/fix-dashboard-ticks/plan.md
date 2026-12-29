# Plan: round money ticks on the dashboard's and a ledger's charts

From [intent.md](intent.md). Each step is its own commit, after its checks pass.

## Steps

1. **`moneyTicks` moves to `ui/chartParts.tsx`**, with `UNITS` and `whole`, and its tests from `profitLoss.test.ts` to `chartParts.test.tsx`, unchanged. `ProfitLossChart.tsx` imports it from there. Nothing on screen changes: `profitLoss.test.ts`, `chartParts.test.tsx` and `profit-loss.spec.ts` pass as before.
   - `accounting.md` (the chart's `moneyTicks` and its new file), `testing.md` (where its tests are).
2. **The dashboard's revenue chart.**
   - End to end first, in `dashboard.spec.ts`: on the sample data, every tick of the revenue chart's money axis is round (`/^\$\d+k?$/`, or `M`) with `$0` among them; then the same with the answer changed by `page.route` so one month's revenue won is `$314,400`, which gives the half today; and the empty dashboard's axis ends at `$100k` (in `states.spec.ts`, beside its empty test). Run on today's code: the `$314,400` case fails.
   - `revenueTicks(months)` in `charts.tsx`: `moneyTicks` over each month's revenue won and expected revenue, or over `$100k` when every month is zero. Unit tests in `charts.test.tsx`: the sample-like months, the `$314,400` month, all zero.
   - *As built:* the sample data itself gave `$314.4k`, so `$314,400` told nothing the sample didn't. The changed answer is one month of $12,350 and every other figure zero, which gave `$3.5k` steps to `$12.4k`; the axis must read `$0`, `$5k`, `$10k`, `$15k`. The empty axis is checked as `$0` to `$100k` in `$20k` steps (recharts gave `$25k` steps).
   - `RevenueChart`'s `YAxis` gets `ticks`, `domain={[ticks[0], ticks.at(-1)]}` and `interval={0}`, as Profit and loss's does.
   - `dashboard.md`: the revenue chart's axis.
3. **A ledger's chart.**
   - End to end first, in `journal.spec.ts`: on the Cash ledger every money tick is round with `$0` among them; and the same with the ledger's answer changed so a month's balance gives a half today (the value found by a run on today's code, written in the test's comment). Run on today's code: the changed case fails.
   - `balanceTicks(months)` in `LedgerPage.tsx`, or the chart passing `moneyTicks` over the balances straight, whichever reads plainer; unit tests in `ledger.test.tsx` for a positive, a negative and an all-zero year.
   - *As built:* a ledger's chart is drawn even for an account with no lines, so it needs the dashboard's `$0` to `$100k` for an all-zero year too. That rule became `axisTicks` in `ui/chartParts.tsx`, used by both charts, and its tests (positive, all below zero, all zero) are in `chartParts.test.tsx`, not `ledger.test.tsx`.
   - The `YAxis` as in step 2.
   - `accounting.md`: a ledger's chart, and the Decision on the ticks reworded (every money axis works out its own). The comment in `profit-loss.spec.ts` now holds; reread it against the code.
4. **The baselines.**
   - `npx playwright test light-unchanged` on Windows: list the shots that fail, and look at each diff. Only a chart's axis and plot may differ.
   - Remake those (`--update-snapshots` on that spec), compare each with the old one by eye, commit. Then `npm run baselines:linux` (Docker Desktop running) from that commit, compare, commit. `npm run lint`'s Linux check passes.
   - `light-unchanged.spec.ts`'s header and `testing.md`'s baseline paragraph name what was remade and why.
5. **Checks and records.**
   - `npm run check` in one run.
   - `ui-check` on the dashboard and the Cash ledger, both themes and languages at 1440: every money tick round, tooltips as before.
   - REVIEW.md (U1 fixed, with its commits), STATUS. The person pushes; CI's result goes into both once `gh run list` says success.

## Review Focus

- Every money axis gets its ticks from one `moneyTicks`, and no chart is left on recharts' own (`grep YAxis`).
- The empty dashboard's axis still runs from `$0` to `$100k`, and a ledger whose year is all zero shows an axis.
- A ledger's negative balances get `$0` among their ticks, and the domain covers the lowest balance.
- The end-to-end checks failed on the old code, each by its changed answer, not only by the sample data.
- Only the charts' axes and plots differ in the remade shots, on both platforms.
- No sentence about a screen the change touches is written without looking at it (Known traps).
