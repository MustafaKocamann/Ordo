# Dashboard

The landing page: how the company's sales are going at a glance. Every figure, chart and list is worked out from the company's own data only. Part of the [spec](../spec.md).

## Screen

The period selector (Last 12 months, Last 6 months, This year) is a segmented control in the page header. Last 12 months is the default. It's kept in the URL and applies to everything marked *(period)*.

**Figures** (all from `GET /api/dashboard`):

| Figure | Definition |
| --- | --- |
| Revenue won *(period)* | Σ value of Won deals with close date in the period |
| Deals won *(period)* | count of the same |
| Win rate *(period)* | Won ÷ (Won + Lost) closed in the period; "–" when there are none |
| Open pipeline | Σ value of open deals, and their count |
| Expected revenue | Σ value × probability ÷ 100 of open deals |
| Overdue follow-ups | count |

**Charts:**

- **Line chart, "Revenue won" *(period)*:** revenue won per month with a light area fill. In "This year" view, months still to come are left blank. A dashed Marigold line shows expected revenue by expected close month for open deals. The money axis has round ticks with `$0` among them, worked out on the page over revenue won and expected revenue (`revenueTicks` in `charts.tsx`, by `axisTicks` in `ui/chartParts.tsx`, as on Profit and loss and a ledger): never the data's own top, which on the sample data read `$314.4k`. With every month at zero the axis runs from `$0` to `$100k`, so the empty chart still shows it.
- **Bar chart, "Deals won and lost" *(period)*:** grouped bars per month, Sea Green for won and Raspberry for lost.
- **Funnel, "Sales funnel" *(period)*:** the classic funnel shape, as stacked trapezoid bands from New at the top to Won at the bottom, with a small gap between bands.
  - **Width:** each band's top edge is as wide as the value that reached that stage, relative to New. It narrows to the next stage's width, so the outline tapers with the data. No band is narrower than a fifth of the funnel, so short stages stay readable. The Won band narrows slightly to close the shape.
  - **Labels:** the stage name sits centred inside the band. Beside the funnel, joined to each band by a faint dotted line, is the value (JetBrains Mono), then "74 deals · 78% moved on". The last part is the share of that stage's deals that reached the next stage, and the Won row has no share.
  - **Colours:** stage colours with Midnight text. Qualified uses `cerulean-strong` instead of Cerulean, because white text on Cerulean fails contrast.
  - **Figures:** each band counts deals created in the period that reached that stage.
  - A deal has reached every stage up to the furthest one in its stage history.
  - A deal created at a later stage counts as having reached the earlier ones.
  - Lost deals count up to the furthest open stage they reached.
- **Open pipeline by stage:** a single stacked bar under the Open pipeline figure, in stage colours.

**Lists:**

- **Follow-ups:** overdue first, then due today, then upcoming, as defined in [Follow-ups](activities.md#follow-ups). Each shows the description, the linked contact or deal (or the "Deleted…" label), the date chip and a Done checkbox.
- **Recent activity:** the last 10 entries by `happened_at`, including stage changes, each linking to its record and showing who added it after its time (see [Who added each record](accounts.md#who-added-each-record)). They come from the whole team.

**Layout** (draft A, Ledger, in `design/dashboard/draft-a-ledger.html`):

- The revenue chart runs full width at the top.
- Below it is a row of four figure panels: win rate, open pipeline with its stage bar, expected revenue, and overdue follow-ups. Where the row is narrower than 56rem (896px), as beside the [Copilot panel](copilot.md#the-panel), they go two across, so a figure such as "$1,937,600" always fits its panel.
- Then the funnel sits beside the won-and-lost chart, and follow-ups sit beside recent activity. Where that row too is narrower than 56rem, the funnel goes above the chart, so its labels keep their size; the funnel is never drawn wider than its own 560px.

## API

| Method and path | Purpose |
| --- | --- |
| `GET /api/dashboard?period=last_12_months\|last_6_months\|calendar_year` | Every figure on the dashboard, computed on the server |
