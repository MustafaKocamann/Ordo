// What every chart shares. A chart is hidden from screen readers and paired with a visually
// hidden summary and table (TextAlternative), so nothing it shows is mouse-only.
import type { Colors } from "./tokens";

/** The axes' tick text: numbers in the mono face, in the muted ink. */
export const axis = (c: Colors) => ({
  fontFamily: "JetBrains Mono, monospace",
  fontSize: 11,
  fill: c.inkMuted,
});

export function TextAlternative({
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
