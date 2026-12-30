// A row's horizontal stacked bar, each part a bucket in its colour from calm to alarm. Hidden from
// screen readers: the table it sits in gives every figure in words.
import { useState } from "react";
import { createPortal } from "react-dom";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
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

/** The gap between the pointer and the tooltip, as recharts' own. */
const OFFSET = 12;

/**
 * The row's name, each bucket it has with its amount, and its total, in the dashboard's tooltip look.
 * Drawn in the page's body at the pointer, not inside the chart: the table scrolls sideways in its
 * panel, and a scrolling box would cut off a tooltip drawn inside it. It turns towards the middle
 * of the window near an edge.
 */
function RowTooltip({
  name,
  figures,
  at,
}: {
  name: string;
  figures: Figures;
  at: { x: number; y: number };
}) {
  const left = at.x > window.innerWidth * 0.6;
  const up = at.y > window.innerHeight * 0.6;
  return createPortal(
    <div
      aria-hidden="true"
      data-testid="aged-balances-tooltip"
      className="pointer-events-none fixed z-50 rounded-[10px] bg-tooltip px-3 py-2 text-xs text-tooltip-ink shadow-lg"
      style={{
        left: at.x + (left ? -OFFSET : OFFSET),
        top: at.y + (up ? -OFFSET : OFFSET),
        transform: `translate(${left ? "-100%" : "0"}, ${up ? "-100%" : "0"})`,
      }}
    >
      <p className="mb-1 font-semibold">{name}</p>
      {barParts(figures).map((p) => (
        <p key={p.key} className="num">
          {bucketName(p.key)}: {price(p.cents)}
        </p>
      ))}
      <p className="num font-semibold">
        {t("Total")}: {price(figures.total_cents)}
      </p>
    </div>,
    document.body,
  );
}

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
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const parts = barParts(figures);
  const data = [Object.fromEntries(parts.map((p) => [p.key, p.cents]))];
  return (
    <div
      className="mt-1.5"
      onMouseMove={(e) => setAt({ x: e.clientX, y: e.clientY })}
      onMouseLeave={() => setAt(null)}
    >
      <ChartArea className="h-4 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            layout="vertical"
            data={data}
            margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
            barCategoryGap={0}
            accessibilityLayer={false}
          >
            <XAxis type="number" hide domain={[0, Math.max(longest, 1)]} />
            <YAxis type="category" hide />
            {parts.map((p) => (
              <Bar
                key={p.key}
                dataKey={p.key}
                stackId="row"
                fill={BUCKET_COLOURS[p.key]}
                // A line of the panel's colour between the parts, so each reads on its own, and a
                // part never narrower than the line would leave it (an $87.65 bill beside $12,600).
                stroke={c.panel}
                strokeWidth={2}
                minPointSize={6}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </ChartArea>
      {at && parts.length > 0 && <RowTooltip name={name} figures={figures} at={at} />}
    </div>
  );
}
