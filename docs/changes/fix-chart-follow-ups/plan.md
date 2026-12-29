# Plan: what Profit and loss's review left open, and the Linux baselines as a check

From [intent.md](intent.md). Each step is its own commit, after its checks pass.

## Steps

1. **The Linux baseline check** (`scripts/check-linux-baselines.mjs`, in `npm run lint`).
   - Run it on today's history: it passes (the Linux set was remade in `9aa183c`).
   - Make it fail on purpose in a scratch commit: a Windows shot changed after its Linux one, a Windows shot with no Linux one. Check the message, then drop the commit.
   - `testing.md`'s lint list; REVIEW.md's "Linux baselines left behind" trap.
2. **U1, the charts' Tab stops.**
   - An end-to-end test first (`keyboard.spec.ts`): Tab through `/`, `/accounting/profit-and-loss` and `/accounting/accounts/cash` until focus is back on the page, and fail if a stop is inside an `aria-hidden` element. It fails on today's code.
   - `ChartArea` in `ui/chartParts.tsx`: the `aria-hidden` box with a height class, a `MutationObserver` giving each `g[class*="recharts-zIndex-layer_"]` without a `tabindex` one of `-1`. A unit test in jsdom: a layer drawn at first and one drawn later both get `-1`.
   - The four charts use it. `interface.md`: Keyboard and focus, and a Decision.
3. **M4, the earliest period.**
   - Unit tests in `profitLoss.test.ts` first: `at=0999`, `at=0999-05` and `at=0999-Q2` give today's period; `isFirst` at January 1000, Q1 1000 and 1000; `tableRange` of those starts at `1000-01`; the page's Earlier there is `aria-disabled` and a press asks for nothing.
   - Fix in `profitLoss.ts` and `ProfitLossPage.tsx`. `accounting.md`.
4. **U3, the round ticks.**
   - Unit tests first, for `moneyTicks` (in `profitLoss.ts`): `-$12k` to `$21k`, the sample's `-$9k` to `$27k`, nothing but zero, all positive, all negative, a range under $1k, `$0` to `$1.2M`. Each tick is a step's multiple, `$0` is among them, at most six, and each whole in its unit.
   - The chart passes them as `ticks` and `domain`. The end-to-end tick check stays.
   - `accounting.png` remade on Windows; commit; then `npm run baselines:linux` (Docker Desktop must be running) and its commit. Both compared by eye: only the axis differs.
   - `accounting.md`, `testing.md`'s baseline paragraph.
5. **Checks and records:** `npm run check`, then REVIEW.md (U1, U3 and M4 fixed) and STATUS.

## Review Focus

- The Linux check: a Windows shot changed after its Linux one fails, in the commit hook and on CI; the commit that brings the Linux set passes; the named exceptions can't hide a later Windows change.
- `ChartArea` reaches every layer recharts draws after the first render (ResponsiveContainer draws once it has measured), and no chart still has its own `aria-hidden` box.
- The Tab test fails on the old code in Chrome and passes after.
- `moneyTicks`: `$0` always, at most six, never a half in its own unit, in both languages.
- The earliest period: Earlier at it sends nothing, the table asks for nothing before `1000-01`, and a year before 1000 in the address is today's period.
