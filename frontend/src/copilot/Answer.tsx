// The model's answer as text. Paragraphs, lists and **bold** become Ordo's own elements; all else
// shows as written. React escapes the text, so no HTML from the model is rendered, no image is
// loaded and no address becomes a link.
import { Fragment, type ReactNode } from "react";

type Block = { kind: "p"; lines: string[] } | { kind: "ul" | "ol"; items: string[] };

const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

/** The answer's lines grouped: a blank line ends a paragraph, list lines make a list. */
function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  for (const line of text.split(/\r?\n/)) {
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const kind = bullet ? "ul" : numbered ? "ol" : line.trim() ? "p" : null;
    if (kind === null) {
      current = null;
      continue;
    }
    if (!current || current.kind !== kind) {
      current = kind === "p" ? { kind, lines: [] } : { kind, items: [] };
      blocks.push(current);
    }
    if (current.kind === "p") current.lines.push(line.trim());
    else current.items.push((bullet ?? numbered)?.[1] ?? "");
  }
  return blocks;
}

/** Text with each **pair** made bold. A lone ** stays as written. */
function inline(text: string): ReactNode[] {
  return text
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) =>
      i % 2 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>,
    );
}

export function Answer({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 text-[16px] text-ink [overflow-wrap:anywhere]">
      {blocksOf(text).map((block, i) => {
        if (block.kind === "p")
          return (
            <p key={i}>
              {block.lines.map((line, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(line)}
                </Fragment>
              ))}
            </p>
          );
        const List = block.kind;
        return (
          <List key={i} className={`pl-5 ${List === "ul" ? "list-disc" : "list-decimal"}`}>
            {block.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
