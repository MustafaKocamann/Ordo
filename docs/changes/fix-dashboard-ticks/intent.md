# Intent: round money ticks on the dashboard's and a ledger's charts

Branch `fix/dashboard-ticks`, from `docs/improve-chart-follow-ups` (`2a30118`, pushed, not yet merged), which is `main` after PR #41 (`647bc4b`) with the commit recording CI on `89019aa`. The person asked for it on 29 Dec 2026: fix U1 from [the chart follow-ups' review](../../REVIEW.md#29-dec-2026-chart-follow-ups-and-the-linux-baseline-check).

## The problem

- **U1 (Minor): the dashboard's revenue chart tops out at a half.** Its money axis keeps recharts' own ticks, so on a local database the top tick read `$314.4k` (`$314,4 B` in Turkish), in both modes and languages. `RevenueChart` (`crm/dashboard/charts.tsx`) gives the axis only a domain, `[0, max]`, or `[0, $100k]` when every month is zero, so recharts picks the steps and ends the axis at the data's top.
- **A ledger's chart has the same axis.** `LedgerPage.tsx`'s 12-month balance chart gives no ticks and no domain either. Nobody has seen a half there yet, but nothing stops one, and `accounting.md`'s Decision on the ticks says both axes "keep recharts' ticks for now".
- **A comment says otherwise.** `e2e/profit-loss.spec.ts` says the money axis has round ticks "as the dashboard's and a ledger's do", written from belief, not from the screens.

## The outcome

- **One `moneyTicks` for every money axis.** It moves from `accounting/profitLoss.ts` to `ui/chartParts.tsx`, next to the charts' other shared parts, with its tests, unchanged: a step of 1, 2 or 5 times a power of ten dollars, `$0` among at most six ticks, each whole in its unit.
- **The dashboard's revenue chart uses it**, over each month's revenue won and expected revenue, with `ticks`, a `domain` from the first tick to the last and `interval={0}`, as Profit and loss does. With every month at zero the axis runs from `$0` to `$100k`, as it does today, so the empty dashboard still shows its axis. The won-and-lost chart counts deals, not money, and keeps `allowDecimals={false}`.
- **A ledger's chart uses it** over the 12 balances. A balance below zero (a credit account, such as Revenue) gets `$0` among its ticks, as on Profit and loss.
- **Tested:** the end-to-end checks come first and fail on today's code. On the dashboard and the Cash ledger, as `profit-loss.spec.ts` does, every money tick is round with `$0` among them; the dashboard's is also run on figures that give a half (the answer changed with `page.route`, as `states.spec.ts` does, to the months that gave `$314.4k`), since the sample data's axis may be round by chance, as Profit and loss's was. The empty dashboard's axis ends at `$100k`. `moneyTicks`' unit tests move with it, and the ticks each chart asks for (revenue and expected, or the balances, with `$100k` for an empty dashboard) are a small function with unit tests of their own.
- **The baselines that change are remade**, on Windows and then on Linux (`npm run baselines:linux`, Docker Desktop running), each compared by eye with the old one: only the chart's axis and plot differ. Which ones change is found by running the light-mode spec, not guessed: `dashboard.png` and `tooltip-revenue.png` may, `ledger.png` may.
- **The spec and the review say it:** `dashboard.md` (the revenue chart's axis), `accounting.md` (a ledger's chart, `moneyTicks`' new home, the Decision reworded), `testing.md` (the new checks, the baselines), REVIEW.md (U1 fixed), STATUS.

## Left out

- The won-and-lost chart's count axis, which is whole already.
- The funnel, which has no axis.
- Any change to how a tick is written (`moneyShort`).

## For the person

- **The ledger is in scope here, though U1 named only the dashboard.** It's the same axis and the same fix, and leaving it is how U1 came about. Say if it should wait.

## Area files

`docs/specs/dashboard.md`, `docs/specs/accounting.md` and `docs/specs/testing.md`. Also `docs/REVIEW.md` and `docs/STATUS.md`.
