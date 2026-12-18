import { t } from "../i18n";

/** Each shown status of a quote, an invoice or a bill: its label and chip colours (spec: Statuses). */
const STATUS: Record<string, { label: string; chip: string }> = {
  draft: { label: "Draft", chip: "bg-mist-tint text-ink" },
  sent: { label: "Sent", chip: "bg-cerulean-tint text-cerulean-strong" },
  expired: { label: "Expired", chip: "bg-marigold-tint text-marigold-text" },
  accepted: { label: "Accepted", chip: "bg-sea-tint text-sea-green-text" },
  declined: { label: "Declined", chip: "bg-raspberry-tint text-raspberry-strong" },
  paid: { label: "Paid", chip: "bg-sea-tint text-sea-green-text" },
  unpaid: { label: "Unpaid", chip: "bg-coral-tint text-coral-text" },
  overdue: { label: "Overdue", chip: "bg-raspberry-tint text-raspberry-strong" },
};

/**
 * A status's name, as a badge says it. The "status" context lets a language word it for one
 * record where the same English means a list elsewhere: Turkish "Gecikti", not "Gecikenler".
 */
export function statusLabel(status: string): string {
  return t(STATUS[status]?.label ?? status, { context: "status" });
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`chip ${STATUS[status]?.chip ?? "bg-mist-tint text-ink"}`}>
      {statusLabel(status)}
    </span>
  );
}
