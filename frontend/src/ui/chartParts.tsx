// What every chart shares. A chart is hidden from screen readers and paired with a visually
// hidden summary and table (TextAlternative), so nothing it shows is mouse-only.
import { useEffect, useRef, type ReactNode } from "react";
import { money, monthYear } from "../format";
import type { Colors } from "./tokens";

// Recharts draws a chart's layers into `<g class="recharts-zIndex-layer_…">` through React
// portals, and React puts its focus listeners on a portal's node. Chrome makes an SVG `<g>` with
// a focus listener a Tab stop, so Tab stopped inside every chart (Profit and loss's U1).
const LAYER = 'g[class*="recharts-zIndex-layer_"]:not([tabindex])';

/**
 * The drawn chart: hidden from screen readers and never a Tab stop. Every recharts chart sits in
 * one, beside its TextAlternative. Its layers get `tabindex="-1"` as recharts draws them, which
 * is after the first render, once ResponsiveContainer has measured.
 */
export function ChartArea({ className, children }: { className: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const untab = () => el.querySelectorAll(LAYER).forEach((g) => g.setAttribute("tabindex", "-1"));
    untab();
    const watch = new MutationObserver(untab);
    watch.observe(el, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} aria-hidden="true" className={className}>
      {children}
    </div>
  );
}

/** The axes' tick text: numbers in the mono face, in the muted ink. */
export const axis = (c: Colors) => ({
  fontFamily: "JetBrains Mono, monospace",
  fontSize: 11,
  fill: c.inkMuted,
});

export function TextAlternative({
  caption,
  summary,
  head,
  rows,
}: {
  /** The table's name, when the page refers to it. */
  caption?: string;
  summary: string;
  head: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="sr-only">
      <p>{summary}</p>
      <table>
        {caption && <caption>{caption}</caption>}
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

/** A chart's tooltip: the month, then each series' amount in whole dollars. */
export function MoneyTooltip({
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
