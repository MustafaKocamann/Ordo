// The dashboard's charts. Each one is hidden from screen readers and paired with a visually
// hidden summary and table, so nothing a chart shows is mouse-only. Charts aren't tab stops.
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { money, moneyShort, monthLabel, monthYear, percent } from "../../format";
import { t } from "../../i18n";
import { useTheme } from "../../theme";
import { STAGE_BAR, STAGE_STYLE } from "../../ui/badges";
import { FIXED, useColors, type Colors } from "../../ui/tokens";
import type { FunnelStage, Month, StageTotal } from "./api";

const SEA = FIXED.seaGreen;
const MARIGOLD = FIXED.marigold;
const RASPBERRY = FIXED.raspberry;
const axis = (c: Colors) => ({
  fontFamily: "JetBrains Mono, monospace",
  fontSize: 11,
  fill: c.inkMuted,
});

function TextAlternative({
  summary,
  head,
  rows,
}: {
  summary: string;
  head: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="sr-only">
      <p>{summary}</p>
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={String(r[0])}>
              {r.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row">
                    {c}
                  </th>
                ) : (
                  <td key={i}>{c}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NoData({ text }: { text: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      <p className="rounded-lg bg-panel/90 px-3 py-1.5 text-sm text-ink-muted">{text}</p>
    </div>
  );
}

function MoneyTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number | null; color: string }[];
  label?: string;
}) {
  if (!active || !payload?.length || !label) return null;
  return (
    <div className="rounded-[10px] bg-tooltip px-3 py-2 text-xs text-tooltip-ink shadow-lg">
      <p className="mb-1 font-semibold">{monthYear(label)}</p>
      {payload
        .filter((p) => p.value !== null && p.value !== undefined)
        .map((p) => (
          <p key={p.name} className="num">
            {p.name}: {money(p.value as number)}
          </p>
        ))}
    </div>
  );
}

/** Revenue won per month, with a light fill, and a dashed line for expected revenue. */
export function RevenueChart({ months }: { months: Month[] }) {
  const c = useColors();
  const GRID = c.grid;
  const AXIS = axis(c);
  const data = months.map((m) => ({
    month: m.month,
    revenue: m.future ? null : m.revenue_cents,
    expected: m.expected_cents || null,
  }));
  const empty = months.every((m) => m.revenue_cents === 0);
  const peak = months.reduce(
    (best, m) => (m.revenue_cents > best.revenue_cents ? m : best),
    months[0],
  );
  return (
    <div className="relative">
      <div aria-hidden="true" className="h-[340px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 16, right: 12, bottom: 4, left: 4 }}
            accessibilityLayer={false}
          >
            <defs>
              <linearGradient id="revenueFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={SEA} stopOpacity={0.22} />
                <stop offset="1" stopColor={SEA} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
            <XAxis
              dataKey="month"
              tickFormatter={(v: string) => monthLabel(v)}
              tick={{ ...AXIS, fontFamily: "Instrument Sans, sans-serif", fontSize: 12 }}
              axisLine={{ stroke: GRID }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v: number) => moneyShort(v)}
              domain={[0, (max: number) => (max > 0 ? max : 10_000_000)]}
              tick={AXIS}
              axisLine={false}
              tickLine={false}
              width={56}
            />
            <Tooltip content={<MoneyTooltip />} cursor={{ stroke: GRID }} />
            <Area
              type="monotone"
              dataKey="revenue"
              name={t("Revenue won")}
              stroke={SEA}
              strokeWidth={3}
              fill="url(#revenueFill)"
              dot={{ r: 3.5, fill: c.panel, stroke: SEA, strokeWidth: 2 }}
              activeDot={{ r: 5 }}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="expected"
              name={t("Expected revenue")}
              stroke={MARIGOLD}
              strokeWidth={2}
              strokeDasharray="5 5"
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {empty && <NoData text={t("No deals closed in this period")} />}
      <TextAlternative
        summary={
          empty
            ? t("No deals closed in this period.")
            : t(
                "Revenue won by month from {{from}} to {{to}}, highest in {{peak}} at {{amount}}.",
                {
                  from: monthYear(months[0].month),
                  to: monthYear(months[months.length - 1].month),
                  peak: monthYear(peak.month),
                  amount: money(peak.revenue_cents),
                },
              )
        }
        head={[t("Month"), t("Revenue won"), t("Expected revenue")]}
        rows={months.map((m) => [
          monthYear(m.month),
          m.future ? t("Still to come") : money(m.revenue_cents),
          money(m.expected_cents),
        ])}
      />
    </div>
  );
}

/** Deals won and lost per month, as grouped bars. */
export function WonLostChart({ months }: { months: Month[] }) {
  const c = useColors();
  const GRID = c.grid;
  const AXIS = axis(c);
  // In dark mode the rows are in ink: Raspberry on the raised surface would be too faint to read.
  const dark = useTheme() === "dark";
  const empty = months.every((m) => m.won === 0 && m.lost === 0);
  const data = months.map((m) => ({
    month: m.month,
    won: m.future ? null : m.won,
    lost: m.future ? null : m.lost,
  }));
  return (
    <div className="relative">
      <div aria-hidden="true" className="h-[320px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 4, bottom: 0, left: -12 }}
            barGap={3}
            accessibilityLayer={false}
          >
            <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
            <XAxis
              dataKey="month"
              tickFormatter={(m: string) => monthLabel(m)[0]}
              tick={{ ...AXIS, fontFamily: "Instrument Sans, sans-serif" }}
              axisLine={{ stroke: GRID }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              domain={[0, (max: number) => Math.max(max, 4)]}
              tick={AXIS}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: c.mistTint }}
              labelFormatter={(m) => monthYear(String(m))}
              contentStyle={{
                borderRadius: 10,
                border: "none",
                fontSize: 12,
                backgroundColor: c.raised,
              }}
              itemStyle={dark ? { color: c.ink } : undefined}
            />
            <Bar
              dataKey="won"
              name={t("Won")}
              fill={SEA}
              radius={[3, 3, 0, 0]}
              maxBarSize={10}
              isAnimationActive={false}
            />
            <Bar
              dataKey="lost"
              name={t("Lost")}
              fill={RASPBERRY}
              radius={[3, 3, 0, 0]}
              maxBarSize={10}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {empty && <NoData text={t("No deals closed in this period")} />}
      <TextAlternative
        summary={t("Deals won and lost by month: {{won}} won and {{lost}} lost.", {
          won: months.reduce((n, m) => n + m.won, 0),
          lost: months.reduce((n, m) => n + m.lost, 0),
        })}
        head={[t("Month"), t("Won"), t("Lost")]}
        rows={months.map((m) => [monthYear(m.month), m.won, m.lost])}
      />
    </div>
  );
}

export type Band = {
  stage: string;
  top: number;
  height: number;
  topWidth: number;
  bottomWidth: number;
  points: string;
};

/**
 * Funnel geometry: each band's top edge is as wide as the value that reached the stage,
 * relative to the first stage, tapering to the next stage's width. No band is narrower
 * than a fifth of the funnel, and the last band narrows slightly to close the shape.
 */
export function funnelBands(stages: FunnelStage[], width: number, height: number, gap = 8): Band[] {
  const n = stages.length;
  const bandHeight = (height - gap * (n - 1)) / n;
  const max = stages[0]?.value_cents || 0;
  const w = (v: number) => (max === 0 ? width * 0.2 : Math.max(width * 0.2, (width * v) / max));
  const cx = width / 2;
  return stages.map((s, i) => {
    const top = i * (bandHeight + gap);
    const topWidth = w(s.value_cents);
    const bottomWidth = i < n - 1 ? w(stages[i + 1].value_cents) : topWidth * 0.82;
    const points = [
      [cx - topWidth / 2, top],
      [cx + topWidth / 2, top],
      [cx + bottomWidth / 2, top + bandHeight],
      [cx - bottomWidth / 2, top + bandHeight],
    ]
      .map((p) => p.map((v) => Math.round(v * 10) / 10).join(","))
      .join(" ");
    return { stage: s.stage, top, height: bandHeight, topWidth, bottomWidth, points };
  });
}

export function funnelCaption(s: FunnelStage) {
  const deals = t("{{count}} deals", { count: s.count });
  return s.moved_on_percent === null
    ? deals
    : t("{{deals}} · {{percent}} moved on", { deals, percent: percent(s.moved_on_percent) });
}

/** The sales funnel as stacked trapezoid bands, with value and share beside each band. */
export function Funnel({
  stages,
  names,
}: {
  stages: FunnelStage[];
  names: Record<string, string>;
}) {
  const W = 560;
  const H = 340;
  const area = 330;
  const bands = funnelBands(stages, area, H);
  const labelX = area + 52;
  const empty = stages.every((s) => s.count === 0);
  const c = useColors();
  return (
    <div className="relative">
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${W} ${H}`}
        // Never drawn wider than its own size, so a full-width row doesn't blow it up.
        className="mx-auto h-auto w-full max-w-[560px]"
        data-testid="funnel"
      >
        {bands.map((b, i) => {
          const s = stages[i];
          const style = STAGE_STYLE[b.stage];
          const mid = b.top + b.height / 2;
          return (
            <g key={b.stage} data-stage={b.stage}>
              <polygon
                points={b.points}
                fill={style.fill}
                stroke={style.fill}
                strokeWidth={4}
                strokeLinejoin="round"
              />
              <text
                x={area / 2}
                y={mid + 5}
                textAnchor="middle"
                style={{ font: "600 14px 'Instrument Sans', sans-serif", fill: style.text }}
              >
                {names[b.stage]}
              </text>
              <line
                x1={area / 2 + (b.topWidth + b.bottomWidth) / 4 + 8}
                x2={labelX - 10}
                y1={mid}
                y2={mid}
                stroke={FIXED.seaMist}
                strokeDasharray="2 4"
              />
              <text
                x={labelX}
                y={mid - 3}
                style={{ font: "600 14px 'JetBrains Mono', monospace", fill: c.ink }}
              >
                {money(s.value_cents)}
              </text>
              <text
                x={labelX}
                y={mid + 14}
                style={{ font: "400 12px 'Instrument Sans', sans-serif", fill: c.inkMuted }}
              >
                {funnelCaption(s)}
              </text>
            </g>
          );
        })}
      </svg>
      {empty && <NoData text={t("No deals created in this period")} />}
      <TextAlternative
        summary={t("Sales funnel for deals created in this period: {{stages}}.", {
          stages: stages.map((s) => `${names[s.stage]} ${s.count}`).join(", "),
        })}
        head={[t("Stage"), t("Value reached"), t("Deals"), t("Moved on")]}
        rows={stages.map((s) => [
          names[s.stage],
          money(s.value_cents),
          s.count,
          s.moved_on_percent === null ? "–" : percent(s.moved_on_percent),
        ])}
      />
    </div>
  );
}

/** Open pipeline by stage, as one stacked bar. */
export function StageBar({
  stages,
  names,
}: {
  stages: StageTotal[];
  names: Record<string, string>;
}) {
  const total = stages.reduce((n, s) => n + s.value_cents, 0);
  return (
    <div>
      <div className="mt-1 flex h-2 gap-0.5 overflow-hidden rounded" aria-hidden="true">
        {total > 0 &&
          stages
            .filter((s) => s.value_cents > 0)
            .map((s) => (
              <span
                key={s.stage}
                className="block h-full"
                style={{
                  width: `${(100 * s.value_cents) / total}%`,
                  background: STAGE_BAR[s.stage],
                }}
              />
            ))}
        {total === 0 && <span className="block h-full w-full bg-mist-tint" />}
      </div>
      <TextAlternative
        summary={t("Open pipeline by stage.")}
        head={[t("Stage"), t("Deals"), t("Value")]}
        rows={stages.map((s) => [names[s.stage], s.count, money(s.value_cents)])}
      />
    </div>
  );
}
