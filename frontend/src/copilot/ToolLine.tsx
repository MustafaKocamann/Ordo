import { AlertCircle, Check, Loader2, Minus } from "lucide-react";
import { Link } from "react-router";
import type { ToolLine as Line } from "./tools";

type State = "running" | "done" | "failed" | "stopped";

const ICON: Record<State, { Icon: typeof Check; className: string }> = {
  running: { Icon: Loader2, className: "animate-spin text-cerulean-strong" },
  done: { Icon: Check, className: "text-sea-green-text" },
  failed: { Icon: AlertCircle, className: "text-raspberry-strong" },
  stopped: { Icon: Minus, className: "text-ink-muted" },
};

/** One tool Copilot used, worded by Ordo, with a link when it names one record. */
export function ToolLine({ line, state, error }: { line: Line; state: State; error?: string }) {
  const { Icon, className } = ICON[state];
  return (
    <p className="flex items-start gap-2 text-[14px] text-ink-muted">
      <Icon size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${className}`} />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {line.to ? (
          <Link to={line.to} className="link">
            {line.text}
          </Link>
        ) : (
          line.text
        )}
        {state === "failed" && error && <span className="text-raspberry-strong">: {error}</span>}
      </span>
    </p>
  );
}
