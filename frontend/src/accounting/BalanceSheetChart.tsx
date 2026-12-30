// The day's two sides as stacked bars of the same height, each part an account in its colour. Hidden
// from screen readers and paired with a TextAlternative, as every chart is.
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money, moneyShort } from "../format";
import { t } from "../i18n";
import { axis, axisTicks, ChartArea, NoData, TextAlternative } from "../ui/chartParts";
import { FIXED, useColors, type Colors } from "../ui/tokens";
import { parts, type Day, type Part, type PartKey } from "./balanceSheet";
import { accountName } from "./words";

/** Each part's name: an account's, Profit to date, or a figure below zero moved across. */
export function partName(key: PartKey): string {
  if (key === "profit") return t("Profit to date");
  if (key === "loss") return t("Loss to date");
  if (key === "overdrawn") return t("Overdrawn cash");
  return accountName(key);
}

/** The brand's chart colours in their order; Raspberry, its alert colour, for a figure below zero. */
function colour(key: PartKey, c: Colors): string {
  const colours: Record<PartKey, string> = {
    cash: FIXED.seaGreen,
    receivable: FIXED.marigold,
    payable: FIXED.coral,
    profit: FIXED.cerulean,
    // Both stay at zero for now (no taxes, no owner's money put in), so they draw no part.
    tax_payable: c.ink,
    owners_equity: c.inkMuted,
    overdrawn: FIXED.raspberry,
    loss: FIXED.raspberry,
  };
  return colours[key];
}

/** The bottom-up order of the parts on both bars. */
const ORDER: PartKey[] = [
  "cash",
  "receivable",
  "payable",
  "tax_payable",
  "owners_equity",
  "profit",
  "loss",
  "overdrawn",
];

type Side = { name: string; parts: Part[]; total: number } & Partial<Record<PartKey, number>>;

function side(name: string, ps: Part[]): Side {
  return {
    name,
    parts: ps,
    total: ps.reduce((n, p) => n + p.cents, 0),
    ...Object.fromEntries(ps.map((p) => [p.key, p.cents])),
  };
}

/** A bar's side, each of its parts with its amount, and its total. */
function SideTooltip({ active, payload }: { active?: boolean; payload?: { payload: Side }[] }) {
  const s = payload?.[0]?.payload;
  if (!active || !s) return null;
  return (
    <div className="rounded-[10px] bg-tooltip px-3 py-2 text-xs text-tooltip-ink shadow-lg">
      <p className="mb-1 font-semibold">{s.name}</p>
      {s.parts.map((p) => (
        <p key={p.key} className="num">
          {partName(p.key)}: {money(p.cents)}
        </p>
      ))}
      <p className="num font-semibold">
        {t("Total")}: {money(s.total)}
      </p>
    </div>
  );
}

export const OWNS_TITLE = () => t("What the business owns");
export const OWES_TITLE = () => t("What it owes, and the owner's share");

export function BalanceSheetChart({ day, name }: { day: Day; name: string }) {
  const c = useColors();
  const p = parts(day);
  const sides = [side(OWNS_TITLE(), p.owns), side(OWES_TITLE(), p.owes)];
  const drawn = ORDER.filter((key) => sides.some((s) => s[key] !== undefined));
  // A day with nothing in the books keeps its axis ($0 to $100k) and says so, as the dashboard's
  // empty charts do.
  const ticks = axisTicks(sides.map((s) => s.total));
  const empty = drawn.length === 0;
  return (
    <div>
      <div
        // Its height stays on a day with no parts, so the columns under the chart don't jump.
        className="mb-2 flex min-h-4 flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-ink-muted"
        aria-hidden="true"
      >
        {drawn.map((key) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <i className="h-2 w-2 rounded-full" style={{ background: colour(key, c) }} />
            {partName(key)}
          </span>
        ))}
      </div>
      <div className="relative">
        <ChartArea className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={sides}
              margin={{ top: 8, right: 12, bottom: 4, left: 4 }}
              accessibilityLayer={false}
            >
              <CartesianGrid stroke={c.grid} strokeDasharray="3 4" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ ...axis(c), fontFamily: "Instrument Sans, sans-serif", fontSize: 12 }}
                axisLine={{ stroke: c.grid }}
                tickLine={false}
              />
              <YAxis
                ticks={ticks}
                domain={[ticks[0], ticks.at(-1)!]}
                interval={0}
                tickFormatter={(v: number) => moneyShort(v)}
                tick={axis(c)}
                axisLine={false}
                tickLine={false}
                width={64}
              />
              {/* Given a fill alone, Recharts outlines the band in a grey of its own. */}
              {!empty && (
                <Tooltip content={<SideTooltip />} cursor={{ fill: c.mistTint, stroke: "none" }} />
              )}
              {/* Recharts draws no axis without a bar: an empty day gets one with nothing in it. */}
              {empty && <Bar dataKey="total" fill="transparent" isAnimationActive={false} />}
              {drawn.map((key) => (
                <Bar
                  key={key}
                  dataKey={key}
                  name={partName(key)}
                  stackId="side"
                  fill={colour(key, c)}
                  // A line of the panel's colour between the parts, so each reads on its own.
                  stroke={c.panel}
                  strokeWidth={2}
                  maxBarSize={140}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartArea>
        {empty && <NoData text={t("Nothing in the books at the end of this day")} />}
      </div>
      <TextAlternative
        summary={
          empty
            ? t("Nothing in the books at the end of this day: {{day}}.", { day: name })
            : t("What the business owns and owes: {{day}}.", { day: name })
        }
        head={[t("Part"), t("Side"), t("Amount")]}
        rows={sides.flatMap((s) =>
          s.parts.map((part) => [partName(part.key), s.name, money(part.cents)]),
        )}
      />
    </div>
  );
}
