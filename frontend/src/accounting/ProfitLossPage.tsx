import { ChevronLeft, ChevronRight, Landmark } from "lucide-react";
import { Link } from "react-router";
import { CATEGORIES, categoryLabel } from "../billing/bills/api";
import { money, monthYear, today } from "../format";
import { lang, t } from "../i18n";
import { useAddressParams } from "../ui/address";
import { EmptyState, LoadError, Loading } from "../ui/states";
import { AccountingShell } from "./pages";
import { useProfitLoss } from "./api";
import { ProfitLossChart } from "./ProfitLossChart";
import {
  change,
  chartRange,
  firstDay,
  isCurrent,
  isFirst,
  isEmpty,
  key,
  KINDS,
  lastDay,
  margin,
  marginChange,
  next,
  parsePeriod,
  previous,
  sum,
  tableRange,
  toKind,
  type Change,
  type Kind,
  type MonthFigures,
  type Period,
} from "./profitLoss";

const KIND_NAME: Record<Kind, () => string> = {
  month: () => t("Month"),
  quarter: () => t("Quarter"),
  year: () => t("Year"),
};

/** "December 2026", "Q4 2026", "2026". */
function periodName(p: Period): string {
  if (p.kind === "month") return monthYear(key(p));
  if (p.kind === "quarter") return t("Q{{quarter}} {{year}}", { quarter: p.index, year: p.year });
  return String(p.year);
}

/** The period's name, marked "so far" while it's still going on. */
function heading(p: Period, now: string): string {
  return isCurrent(p, now) ? t("{{period}} so far", { period: periodName(p) }) : periodName(p);
}

const locale = () => (lang === "tr" ? "tr-TR" : "en-US");
const signed = (n: number, options: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(locale(), { signDisplay: "exceptZero", ...options }).format(n);
const DASH = "–";

function changeText(c: Change): string {
  if (c.kind === "new") return t("New");
  if (c.kind === "none") return DASH;
  return signed(c.value, { style: "percent", maximumFractionDigits: 0 });
}

function marginText(share: number | null): string {
  if (share === null) return DASH;
  return new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 1 }).format(
    share,
  );
}

function pointsText(points: number | null): string {
  if (points === null) return DASH;
  // The count picks "pt" or "pts"; the shown number keeps its sign.
  const shown = signed(points, { maximumFractionDigits: 1 });
  return t("{{count}} pts", { count: Math.abs(points), points: shown });
}

/** A profit's change in dollars, with its sign, since a profit can turn into a loss. */
const moneyChange = (cents: number) => (cents > 0 ? `+${money(cents)}` : money(cents));

function PeriodControl({
  period,
  now,
  onChange,
}: {
  period: Period;
  now: string;
  /** Moves the period: `to` gets the address's latest period, which may not be drawn yet. */
  onChange: (to: (p: Period) => Period) => void;
}) {
  const atNow = isCurrent(period, now);
  const atFirst = isFirst(period);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-4">
      <div role="group" aria-label={t("Period")} className="seg">
        {KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={period.kind === kind}
            onClick={() => onChange((p) => toKind(p, kind, now))}
          >
            {KIND_NAME[kind]()}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="icon-btn"
          aria-label={t("Earlier")}
          aria-disabled={atFirst || undefined}
          // As Later: checked on the period last asked for. At the earliest it changes nothing.
          onClick={() => onChange((p) => (isFirst(p) ? p : previous(p)))}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <p className="min-w-44 text-center font-semibold" aria-live="polite">
          {heading(period, now)}
        </p>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("Later")}
          aria-disabled={atNow || undefined}
          // Checked on the period last asked for, not the drawn one: after an Earlier the page
          // hasn't drawn yet, Later still counts. At today's period it changes nothing.
          onClick={() => onChange((p) => (isCurrent(p, now) ? p : next(p)))}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

const CELL = "px-3 py-2 num text-right";

/** One line of the table: its name, the two periods' amounts and the change. */
function Row({
  name,
  href,
  now,
  before,
  delta,
  strong = false,
}: {
  name: string;
  /** The Journal's entries behind the period's amount, for one account. */
  href?: string;
  now: string;
  before: string;
  delta: string;
  strong?: boolean;
}) {
  return (
    <tr className={`border-t border-grid/70 ${strong ? "font-semibold" : ""}`}>
      {/* A th is bold by default: a category and the margin are in the row's own weight. */}
      <th scope="row" className={`px-3 py-2 text-left ${strong ? "font-semibold" : "font-normal"}`}>
        {name}
      </th>
      <td className={CELL}>
        {href ? (
          <Link to={href} className={`link ${strong ? "font-semibold" : ""}`}>
            {now}
          </Link>
        ) : (
          now
        )}
      </td>
      <td className={CELL}>{before}</td>
      <td className={CELL}>{delta}</td>
    </tr>
  );
}

/** The period, the period before and the change: revenue, each category, totals, profit and margin. */
function Table({ rows, period, now }: { rows: MonthFigures[]; period: Period; now: string }) {
  const before = previous(period);
  const a = sum(rows, period);
  const b = sum(rows, before);
  const spent = CATEGORIES.filter((c) => a.expenses[c] || b.expenses[c]);
  const journal = (account: string) =>
    `/accounting/journal?account=${account}&from=${firstDay(period)}&to=${lastDay(period)}`;
  const HEAD = "h-9 bg-mist-tint/60 px-3 font-medium text-right";
  return (
    <section className="panel">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{heading(period, now)}</caption>
        <thead>
          <tr className="text-[13px] text-ink-muted">
            <td className="h-9 rounded-l-lg bg-mist-tint/60" />
            <th scope="col" className={HEAD}>
              {heading(period, now)}
            </th>
            <th scope="col" className={HEAD}>
              {periodName(before)}
            </th>
            <th scope="col" className={`${HEAD} rounded-r-lg`}>
              {isCurrent(period, now) ? t("Change so far") : t("Change")}
            </th>
          </tr>
        </thead>
        <tbody>
          <Row
            name={t("Revenue")}
            href={journal("revenue")}
            now={money(a.revenue)}
            before={money(b.revenue)}
            delta={changeText(change(a.revenue, b.revenue))}
            strong
          />
        </tbody>
        <tbody>
          <tr className="border-t border-grid/70">
            <th scope="rowgroup" colSpan={4} className="px-3 pt-4 pb-1 text-left font-semibold">
              {t("Expenses")}
            </th>
          </tr>
          {spent.map((c) => (
            <Row
              key={c}
              name={categoryLabel(c)}
              href={journal(`expense_${c}`)}
              now={money(a.expenses[c] ?? 0)}
              before={money(b.expenses[c] ?? 0)}
              delta={changeText(change(a.expenses[c] ?? 0, b.expenses[c] ?? 0))}
            />
          ))}
          <Row
            name={t("Total expenses")}
            now={money(a.totalExpenses)}
            before={money(b.totalExpenses)}
            delta={changeText(change(a.totalExpenses, b.totalExpenses))}
            strong
          />
        </tbody>
        <tbody className="border-t-2 border-sea-mist">
          <Row
            name={t("Profit")}
            now={money(a.profit)}
            before={money(b.profit)}
            delta={moneyChange(a.profit - b.profit)}
            strong
          />
          <Row
            name={t("Profit margin")}
            now={marginText(margin(a.revenue, a.profit))}
            before={marginText(margin(b.revenue, b.profit))}
            delta={pointsText(marginChange(a, b))}
          />
        </tbody>
      </table>
    </section>
  );
}

type Months = ReturnType<typeof useProfitLoss>;

/** A query's figures, or what to show while they load or once they've failed to. */
function loaded(q: Months) {
  if (q.data !== undefined) return null;
  return q.isPending ? <Loading /> : <LoadError error={q.error} />;
}

/** The chart and the table; what they show stays when loading them again fails. */
function Report({
  chart,
  table,
  period,
  now,
  onMonth,
}: {
  chart: Months;
  table: Months;
  period: Period;
  now: string;
  onMonth: (month: string) => void;
}) {
  if (chart.data === undefined) return loaded(chart);
  const quiet = isEmpty(chart.data);
  if (quiet && table.data !== undefined && isEmpty(table.data))
    return (
      <section className="panel">
        <EmptyState
          icon={Landmark}
          message={t(
            "Each month's revenue, expenses and profit will appear here once you send an invoice or add a bill.",
          )}
        />
      </section>
    );
  return (
    <>
      {!quiet && (
        <section className="panel mb-4" aria-labelledby="profit-loss-chart">
          <h2 id="profit-loss-chart" className="mb-1">
            {t("Last 12 months")}
          </h2>
          <ProfitLossChart rows={chart.data} onMonth={onMonth} />
        </section>
      )}
      {loaded(table) ?? <Table rows={table.data ?? []} period={period} now={now} />}
    </>
  );
}

/** Profit and loss: the period in the address, the last 12 months' chart and the period's table. */
export function ProfitLossPage() {
  const now = today();
  const [params, edit] = useAddressParams();
  const period = parsePeriod({ period: params.get("period"), at: params.get("at") }, now);
  // Each move starts from the period last asked for, not the one drawn: two presses before the page
  // redraws (a busy machine) are two steps, and a Later past today's period stops at it.
  const go = (to: (p: Period) => Period) =>
    edit((address) => {
      const asked = to(parsePeriod({ period: address.get("period"), at: address.get("at") }, now));
      // Read back as the address would be, so a period after today's becomes today's.
      const p = parsePeriod({ period: asked.kind, at: key(asked) }, now);
      address.set("period", p.kind);
      address.set("at", key(p));
    });
  const twelve = chartRange(now);
  const chart = useProfitLoss(twelve.from, twelve.to);
  const range = tableRange(period);
  const table = useProfitLoss(range.from, range.to);
  return (
    <AccountingShell
      page="profit-and-loss"
      sub={t(
        "Revenue counts when an invoice is sent, and an expense on its bill's date, so profit isn't the cash in the bank.",
      )}
    >
      <PeriodControl period={period} now={now} onChange={go} />
      <Report
        chart={chart}
        table={table}
        period={period}
        now={now}
        onMonth={(m) => go(() => parsePeriod({ period: "month", at: m }, now))}
      />
    </AccountingShell>
  );
}
