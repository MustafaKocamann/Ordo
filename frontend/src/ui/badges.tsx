import { AlertCircle, CalendarClock, Check } from "lucide-react";
import { useStageName } from "../crm/deals/api";
import { followUpState, lateLabel, shortDay } from "../format";
import { t } from "../i18n";
import { FIXED } from "./tokens";

/**
 * Stage colours (spec: Decisions). Fills with Midnight text; Qualified and Lost use the deep
 * cerulean and raspberry behind white text. Fills that carry text are the same in both modes.
 */
export const STAGE_STYLE: Record<
  string,
  { fill: string; text: string; dot: string; chip: string }
> = {
  new: {
    fill: FIXED.seaMist,
    text: FIXED.midnight,
    dot: "bg-sea-mist",
    chip: "bg-mist-tint text-ink",
  },
  qualified: {
    fill: FIXED.ceruleanDeep,
    text: FIXED.white,
    dot: "bg-cerulean",
    chip: "bg-cerulean-tint text-cerulean-strong",
  },
  proposal: {
    fill: FIXED.marigold,
    text: FIXED.midnight,
    dot: "bg-marigold",
    chip: "bg-marigold-tint text-marigold-text",
  },
  negotiation: {
    fill: FIXED.coral,
    text: FIXED.midnight,
    dot: "bg-coral",
    chip: "bg-coral-tint text-coral-text",
  },
  won: {
    fill: FIXED.seaGreen,
    text: FIXED.midnight,
    dot: "bg-sea-green",
    chip: "bg-sea-tint text-sea-green-text",
  },
  lost: {
    // Midnight on Raspberry is ≈3.3:1, and white on it ≈3.6:1, so Lost's fill is the deep one.
    fill: FIXED.raspberryDeep,
    text: FIXED.white,
    dot: "bg-raspberry",
    chip: "bg-raspberry-tint text-raspberry-strong",
  },
};

/** Bar and chart fills, in the brand's stage order. */
export const STAGE_BAR: Record<string, string> = {
  new: FIXED.seaMist,
  qualified: FIXED.cerulean,
  proposal: FIXED.marigold,
  negotiation: FIXED.coral,
  won: FIXED.seaGreen,
  lost: FIXED.raspberry,
};

/** A stage's chip, named from its key by the one stage-name hook. */
export function StageBadge({ stage }: { stage: string }) {
  const s = STAGE_STYLE[stage] ?? STAGE_STYLE.new;
  const stageName = useStageName();
  return (
    <span className={`chip ${s.chip}`}>
      <i className={`inline-block h-2 w-2 rounded-full ${s.dot}`} aria-hidden="true" />
      {stageName(stage)}
    </span>
  );
}

export function LateBadge({ closeDate }: { closeDate: string }) {
  return (
    <span className="chip bg-raspberry-tint text-raspberry-strong" title={lateLabel(closeDate)}>
      <AlertCircle size={12} aria-hidden="true" />
      {t("Late")}
      <span className="font-medium">· {lateLabel(closeDate)}</span>
    </span>
  );
}

const STATUS: Record<string, { label: string; chip: string }> = {
  lead: { label: "Lead", chip: "bg-mist-tint text-ink" },
  qualified: { label: "Qualified", chip: "bg-cerulean-tint text-cerulean-strong" },
  customer: { label: "Customer", chip: "bg-sea-tint text-sea-green-text" },
};

export const STATUS_LABEL: Record<string, string> = Object.fromEntries(
  Object.entries(STATUS).map(([k, v]) => [k, v.label]),
);

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.lead;
  return <span className={`chip ${s.chip}`}>{t(s.label)}</span>;
}

const FOLLOW_UP_CHIP = {
  overdue: "bg-raspberry-tint text-raspberry-strong",
  today: "bg-marigold-tint text-marigold-text",
  upcoming: "bg-cerulean-tint text-cerulean-strong",
  later: "bg-mist-tint text-ink",
  done: "bg-sea-tint text-sea-green-text",
};

const NEXT_TEXT = {
  overdue: "font-semibold text-raspberry-strong",
  today: "font-semibold text-marigold-text",
  upcoming: "text-ink",
  later: "text-ink",
  done: "text-ink",
};

/**
 * An open deal's next step: its next follow-up, or a plain note that there's none. It sits under a
 * "Next step" label; `compact` is one quiet line for a pipeline card, coloured by the follow-up's state.
 */
export function NextStep({ date, compact = false }: { date: string | null; compact?: boolean }) {
  if (compact) {
    if (!date) return <span className="text-ink-muted">{t("No next step")}</span>;
    const state = followUpState(date, false);
    return (
      <span
        className={`relative inline-flex min-w-0 items-center gap-1 ${NEXT_TEXT[state]}`}
        title={t("Next step")}
      >
        <CalendarClock size={12} aria-hidden="true" className="shrink-0" />
        <span className="sr-only">{t("Next step")}: </span>
        <span className="num truncate">{state === "today" ? t("Due today") : shortDay(date)}</span>
      </span>
    );
  }
  if (!date) return <span className="chip bg-mist-tint text-ink-muted">{t("No next step")}</span>;
  return <FollowUpChip date={date} done={false} />;
}

/** An open deal nobody has touched for a while. */
export function QuietBadge({ days, compact = false }: { days: number; compact?: boolean }) {
  return (
    <span className={`chip bg-marigold-tint text-marigold-text ${compact ? "!px-1.5 !py-0" : ""}`}>
      {t("{{count}} days quiet", { count: days })}
    </span>
  );
}

export function FollowUpChip({ date, done }: { date: string; done: boolean }) {
  const state = followUpState(date, done);
  const day = shortDay(date);
  const label =
    state === "today"
      ? t("Due today")
      : state === "overdue"
        ? t("Overdue · {{day}}", { day })
        : day;
  return (
    <span className={`chip ${FOLLOW_UP_CHIP[state]}`}>
      {state === "done" && <Check size={12} aria-hidden="true" />}
      {state === "done" ? t("Done · {{day}}", { day }) : label}
    </span>
  );
}
