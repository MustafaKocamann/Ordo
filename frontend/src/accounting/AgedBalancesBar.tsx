// A row's horizontal stacked bar, each part a bucket in its colour from calm to alarm. Hidden from
// screen readers: the table it sits in gives every figure in words.
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { price } from "../format";
import { t } from "../i18n";
import { ChartArea } from "../ui/chartParts";
import { FIXED, useColors } from "../ui/tokens";
import { barParts, bucketName, type BucketKey, type Figures } from "./agedBalances";

/** The buckets' colours, the same in both modes: the brand's chart order, then its alert colour deepened. */
export const BUCKET_COLOURS: Record<BucketKey, string> = {
  not_due: FIXED.seaGreen,
  days_1_30: FIXED.marigold,
  days_31_60: FIXED.coral,
  days_61_90: FIXED.raspberry,
  days_over_90: FIXED.raspberryDeep,
};

/** A bucket's colour as a dot, beside its name in a column's heading. */
export function BucketDot({ bucket }: { bucket: BucketKey }) {
  return (
    <i
      aria-hidden="true"
      className="inline-block h-2 w-2 shrink-0 rounded-full"
      style={{ background: BUCKET_COLOURS[bucket] }}
    />
  );
}

type Datum = { name: string; total: number } & Partial<Record<BucketKey, number>>;

/** The row's name, each bucket it has with its amount, and its total, as the dashboard's tooltips. */
function RowTooltip({ active, payload }: { active?: boolean; payload?: { payload: Datum }[] }) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  return (
    <div className="rounded-[10px] bg-tooltip px-3 py-2 text-xs text-tooltip-ink shadow-lg">
      <p className="mb-1 font-semibold">{d.name}</p>
      {barParts({ buckets: { ...ZERO, ...d }, total_cents: d.total }).map((p) => (
        <p key={p.key} className="num">
          {bucketName(p.key)}: {price(p.cents)}
        </p>
      ))}
      <p className="num font-semibold">
        {t("Total")}: {price(d.total)}
      </p>
    </div>
  );
}

const ZERO: Record<BucketKey, number> = {
  not_due: 0,
  days_1_30: 0,
  days_31_60: 0,
  days_61_90: 0,
  days_over_90: 0,
};

export function AgedBalancesBar({
  name,
  figures,
  longest,
}: {
  name: string;
  figures: Figures;
  /** The longest row's total: every bar is drawn against it, so their lengths compare. */
  longest: number;
}) {
  const c = useColors();
  const parts = barParts(figures);
  const data: Datum[] = [
    { name, total: figures.total_cents, ...Object.fromEntries(parts.map((p) => [p.key, p.cents])) },
  ];
  return (
    <ChartArea className="mt-1.5 h-4 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          layout="vertical"
          data={data}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          barCategoryGap={0}
          accessibilityLayer={false}
        >
          <XAxis type="number" hide domain={[0, Math.max(longest, 1)]} />
          <YAxis type="category" dataKey="name" hide />
          <Tooltip
            content={<RowTooltip />}
            cursor={false}
            allowEscapeViewBox={{ x: true, y: true }}
            wrapperStyle={{ zIndex: 20 }}
          />
          {parts.map((p) => (
            <Bar
              key={p.key}
              dataKey={p.key}
              stackId="row"
              fill={BUCKET_COLOURS[p.key]}
              // A line of the panel's colour between the parts, so each reads on its own.
              stroke={c.panel}
              strokeWidth={2}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartArea>
  );
}
