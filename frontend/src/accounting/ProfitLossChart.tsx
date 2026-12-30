// The last 12 months' revenue and expenses as columns side by side, and the profit as a line, on
// one money axis. Hidden from screen readers and paired with a TextAlternative, as every chart is.
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CATEGORIES, categoryLabel } from "../billing/bills/api";
import { money, moneyShort, monthLabel, monthYear } from "../format";
import { t } from "../i18n";
import { axis, ChartArea, moneyTicks, TextAlternative } from "../ui/chartParts";
import { FIXED, useColors } from "../ui/tokens";
import { byMonth, type MonthFigures, type MonthTotals } from "./profitLoss";

/** The month, its revenue, each category with an amount, its expenses and its profit. */
function MonthTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: MonthTotals }[];
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  const spent = CATEGORIES.filter((c) => point.expenses[c]);
  return (
    <div className="rounded-[10px] bg-tooltip px-3 py-2 text-xs text-tooltip-ink shadow-lg">
      <p className="mb-1 font-semibold">{monthYear(point.month)}</p>
      <p className="num">
        {t("Revenue")}: {money(point.revenue)}
      </p>
      {spent.map((c) => (
        <p key={c} className="num pl-3">
          {categoryLabel(c)}: {money(point.expenses[c])}
        </p>
      ))}
      <p className="num">
        {t("Expenses")}: {money(point.totalExpenses)}
      </p>
      <p className="num font-semibold">
        {t("Profit")}: {money(point.profit)}
      </p>
    </div>
  );
}

function Swatch({ color, line = false }: { color: string; line?: boolean }) {
  return line ? (
    <i className="h-0.5 w-3" style={{ background: color }} />
  ) : (
    <i className="h-2 w-2 rounded-full" style={{ background: color }} />
  );
}

export function ProfitLossChart({
  rows,
  onMonth,
}: {
  rows: MonthFigures[];
  /** A month's columns clicked: the page shows that month. */
  onMonth: (month: string) => void;
}) {
  const c = useColors();
  const AXIS = axis(c);
  const points = byMonth(rows);
  const ticks = moneyTicks(points.flatMap((p) => [p.revenue, p.totalExpenses, p.profit]));
  const legend = [
    { name: t("Revenue"), color: FIXED.seaGreen, line: false },
    { name: t("Expenses"), color: FIXED.raspberry, line: false },
    { name: t("Profit"), color: c.ink, line: true },
  ];
  const first = rows[0].month;
  const last = rows[rows.length - 1].month;
  return (
    <div>
      <div className="mb-2 flex justify-end gap-4 text-xs text-ink-muted" aria-hidden="true">
        {legend.map((l) => (
          <span key={l.name} className="inline-flex items-center gap-1.5">
            <Swatch color={l.color} line={l.line} />
            {l.name}
          </span>
        ))}
      </div>
      <ChartArea className="h-[320px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={points}
            margin={{ top: 8, right: 12, bottom: 4, left: 4 }}
            barGap={3}
            accessibilityLayer={false}
            className="cursor-pointer"
            onClick={(state) => {
              if (typeof state.activeLabel === "string") onMonth(state.activeLabel);
            }}
          >
            <CartesianGrid stroke={c.grid} strokeDasharray="3 4" vertical={false} />
            <XAxis
              dataKey="month"
              tickFormatter={(m: string) => monthLabel(m)}
              tick={{ ...AXIS, fontFamily: "Instrument Sans, sans-serif", fontSize: 12 }}
              axisLine={{ stroke: c.grid }}
              tickLine={false}
            />
            <YAxis
              ticks={ticks}
              domain={[ticks[0], ticks.at(-1)!]}
              interval={0}
              tickFormatter={(v: number) => moneyShort(v)}
              tick={AXIS}
              axisLine={false}
              tickLine={false}
              width={64}
            />
            <ReferenceLine y={0} stroke={c.inkMuted} />
            {/* A composed chart's cursor is a line: in `grid`, not Recharts' own #ccc. */}
            <Tooltip content={<MonthTooltip />} cursor={{ stroke: c.grid }} />
            <Bar
              dataKey="revenue"
              name={t("Revenue")}
              fill={FIXED.seaGreen}
              radius={[3, 3, 0, 0]}
              maxBarSize={18}
              isAnimationActive={false}
            />
            <Bar
              dataKey="totalExpenses"
              name={t("Expenses")}
              fill={FIXED.raspberry}
              radius={[3, 3, 0, 0]}
              maxBarSize={18}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="profit"
              name={t("Profit")}
              stroke={c.ink}
              strokeWidth={2}
              dot={{ r: 3, fill: c.panel, stroke: c.ink, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartArea>
      <TextAlternative
        summary={t("Revenue, expenses and profit by month from {{from}} to {{to}}.", {
          from: monthYear(first),
          to: monthYear(last),
        })}
        head={[t("Month"), t("Revenue"), t("Expenses"), t("Profit")]}
        rows={points.map((p) => [
          monthYear(p.month),
          money(p.revenue),
          money(p.totalExpenses),
          money(p.profit),
        ])}
      />
    </div>
  );
}
