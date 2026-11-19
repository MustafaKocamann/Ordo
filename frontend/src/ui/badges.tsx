import { AlertCircle, Check } from "lucide-react";
import { followUpState, lateLabel, shortDay } from "../format";
import { t } from "../i18n";

/** Stage colours (spec concern 4). Fills with dark text; Qualified uses the strong cerulean behind white text. */
export const STAGE_STYLE: Record<string, { fill: string; text: string; dot: string; chip: string }> = {
  new: { fill: "#CDD8DB", text: "#073B4C", dot: "bg-sea-mist", chip: "bg-mist-tint text-ink" },
  qualified: { fill: "#0C6A8A", text: "#FFFFFF", dot: "bg-cerulean", chip: "bg-cerulean-tint text-cerulean-strong" },
  proposal: { fill: "#FFC145", text: "#073B4C", dot: "bg-marigold", chip: "bg-marigold-tint text-marigold-text" },
  negotiation: { fill: "#F78C6B", text: "#073B4C", dot: "bg-coral", chip: "bg-coral-tint text-coral-text" },
  won: { fill: "#06D6A0", text: "#073B4C", dot: "bg-sea-green", chip: "bg-sea-tint text-sea-green-text" },
  lost: { fill: "#EF476F", text: "#073B4C", dot: "bg-raspberry", chip: "bg-raspberry-tint text-raspberry-strong" },
};

/** Bar and chart fills, in the brand's stage order. */
export const STAGE_BAR: Record<string, string> = {
  new: "#CDD8DB",
  qualified: "#118AB2",
  proposal: "#FFC145",
  negotiation: "#F78C6B",
  won: "#06D6A0",
  lost: "#EF476F",
};

export function StageBadge({ stage, name }: { stage: string; name: string }) {
  const s = STAGE_STYLE[stage] ?? STAGE_STYLE.new;
  return (
    <span className={`chip ${s.chip}`}>
      <i className={`inline-block h-2 w-2 rounded-full ${s.dot}`} aria-hidden="true" />
      {t(name)}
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

export const STATUS_LABEL: Record<string, string> = Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v.label]));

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

export function FollowUpChip({ date, done }: { date: string; done: boolean }) {
  const state = followUpState(date, done);
  const day = shortDay(date);
  const label = state === "today" ? t("Due today") : state === "overdue" ? t("Overdue · {{day}}", { day }) : day;
  return (
    <span className={`chip ${FOLLOW_UP_CHIP[state]}`}>
      {state === "done" && <Check size={12} aria-hidden="true" />}
      {state === "done" ? t("Done · {{day}}", { day }) : label}
    </span>
  );
}
