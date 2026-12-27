import { AlertCircle, ArrowRight, Check, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { t } from "../i18n";
import { StageBadge } from "../ui/badges";
import type { Card, CardRow } from "./cards";

export type CardState = "waiting" | "running" | "confirmed" | "cancelled" | "failed";

function Value({ row, value }: { row: CardRow; value: string }) {
  if (row.stage) return <StageBadge stage={value} />;
  // Money, dates and numbers in JetBrains Mono, as on every screen.
  const mono = /^[$\d-]/.test(value);
  return <span className={mono ? "num" : "break-words"}>{value || "—"}</span>;
}

/** A change waiting for the person's answer. Its heading takes the focus, never Confirm, so a
 *  stray Enter confirms nothing. */
export function ChangeCard({
  card,
  state,
  error,
  onConfirm,
  onCancel,
}: {
  card: Card;
  state: CardState;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => heading.current?.focus(), []);
  // Confirm and Cancel go away once used, which would drop the focus to the page. It stays on the
  // card instead, unless it's already elsewhere (a new message cancels a card from the box).
  useEffect(() => {
    if (state === "waiting") return;
    const focused = document.activeElement;
    if (!focused || focused === document.body || group.current?.contains(focused))
      heading.current?.focus();
  }, [state]);
  const open = state === "waiting" || state === "running";
  // While the change saves, a press does nothing: the buttons aren't disabled, so they keep the
  // focus until the card hands it to its heading.
  const busy = state === "running";

  return (
    <div
      ref={group}
      role="group"
      aria-labelledby={headingId}
      className="rounded-xl bg-cerulean-tint p-4 text-[14px] text-ink"
    >
      <h3
        id={headingId}
        ref={heading}
        tabIndex={-1}
        className="text-[14px] font-semibold focus:outline-none"
      >
        {card.heading}
      </h3>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        {card.rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-ink-muted">{row.label}</dt>
            <dd className="flex flex-wrap items-center gap-1.5">
              {row.before !== undefined && (
                <>
                  <Value row={row} value={row.before} />
                  <ArrowRight size={14} aria-label={t("to")} className="text-ink-muted" />
                </>
              )}
              <Value row={row} value={row.after} />
            </dd>
          </div>
        ))}
      </dl>
      {open && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => busy || onConfirm()}
            aria-disabled={busy || undefined}
          >
            {t("Confirm")}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => busy || onCancel()}
            aria-disabled={busy || undefined}
          >
            {t("Cancel")}
          </button>
        </div>
      )}
      {state === "confirmed" && (
        <p className="mt-3 flex items-center gap-1.5 font-medium text-sea-green-text">
          <Check size={16} aria-hidden="true" />
          {t("Confirmed")}
        </p>
      )}
      {state === "cancelled" && (
        <p className="mt-3 flex items-center gap-1.5 font-medium text-ink-muted">
          <X size={16} aria-hidden="true" />
          {t("Cancelled")}
        </p>
      )}
      {state === "failed" && (
        <p className="mt-3 flex items-start gap-1.5 text-raspberry-strong">
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
