// The import's preview table: what happens to each row, with every mapped field, money and dates
// as the screen shows them, and a filter by what happens.
import { useState } from "react";
import { dateLabel, money, percent, price } from "../format";
import { t } from "../i18n";
import { Segmented } from "../ui/fields";
import {
  FIELD_LABEL,
  VALUE_CHOICES,
  type Kind,
  type Mapping,
  type Outcome,
  type Preview,
  type PreviewRow,
} from "./api";
import { CELL, HEAD, WithNumbers } from "./ImportParts";

/** What Ordo saves for each kind, in the order the preview shows it. */
const SAVED: Record<Kind, string[]> = {
  organizations: ["name", "website", "industry", "notes"],
  contacts: ["name", "email", "phone", "job_title", "organization", "status"],
  deals: ["name", "organization", "stage", "value", "probability", "close_date"],
  products: ["name", "description", "unit_price"],
};
/** Shown whether mapped or not, so a missing one shows as a dash. */
const ALWAYS: Record<Kind, string[]> = {
  organizations: ["name", "website", "industry"],
  contacts: ["name", "email", "organization"],
  deals: ["name", "organization", "stage", "value", "close_date"],
  products: ["name", "unit_price"],
};
/** The mapping's fields that Ordo saves under another: a contact's names become its name, and a
 * mobile phone its phone when there's no other. */
const SAVED_AS: Record<string, string> = {
  first_name: "name",
  last_name: "name",
  mobile_phone: "phone",
};

/** The preview's columns: every field that's mapped, and the kind's main ones. */
function shownFields(mapping: Mapping): string[] {
  const mapped = new Set(mapping.columns.map((f) => (f ? (SAVED_AS[f] ?? f) : null)));
  return SAVED[mapping.kind].filter((f) => ALWAYS[mapping.kind].includes(f) || mapped.has(f));
}

/** Money, numbers and dates are in JetBrains Mono, right-aligned, and a date never breaks. */
const NUMERIC = new Set(["value", "unit_price", "probability"]);
function cellClass(field: string): string {
  if (NUMERIC.has(field)) return `${CELL} num whitespace-nowrap text-right`;
  if (field === "close_date") return `${CELL} num whitespace-nowrap`;
  // A long text breaks only between words, unless one word is wider than the column.
  return `${CELL} max-w-xs break-words`;
}

const OUTCOME: Record<Outcome, { label: string; chip: string }> = {
  added: { label: "To add", chip: "bg-sea-tint text-sea-green-text" },
  skipped: { label: "Skipped", chip: "bg-mist-tint text-ink" },
  invalid: { label: "Not imported", chip: "bg-raspberry-tint text-raspberry-strong" },
};

const STAGE_LABEL = Object.fromEntries(VALUE_CHOICES.stage.map((s) => [s.value, s.label]));
const STATUS_LABEL = Object.fromEntries(VALUE_CHOICES.status.map((s) => [s.value, s.label]));

/** How a field's value reads, when it was read as Ordo saves it; null when it wasn't. */
const READS: Record<string, (value: unknown) => string | null> = {
  value: (v) => (typeof v === "number" ? money(v) : null),
  unit_price: (v) => (typeof v === "number" ? price(v) : null),
  probability: (v) => (typeof v === "number" ? percent(v) : null),
  stage: (v) => (typeof v === "string" && STAGE_LABEL[v] ? t(STAGE_LABEL[v]) : null),
  status: (v) => (typeof v === "string" && STATUS_LABEL[v] ? t(STATUS_LABEL[v]) : null),
  close_date: (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? dateLabel(v) : null),
};

/** A value as the screen shows it: money with its currency, a date in the person's format, a
 * stage or status by its name. A value that wasn't read (a row not imported) shows as written. */
function shown(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return READS[field]?.(value) ?? String(value);
}

function Reason({ row }: { row: PreviewRow }) {
  if (row.outcome === "invalid" && row.problem)
    return (
      <>
        {row.problem.field && (
          <span className="font-medium">
            {t(FIELD_LABEL[row.problem.field] ?? row.problem.field)}:{" "}
          </span>
        )}
        {t(row.problem.message)}
      </>
    );
  if (row.outcome === "skipped")
    return (
      <>{row.same_as ? t("Same as line {{line}}", { line: row.same_as }) : t("Already in Ordo")}</>
    );
  return <>{row.note ? t(row.note) : ""}</>;
}

type Filter = "all" | Outcome;

export function PreviewTable({ preview, mapping }: { preview: Preview; mapping: Mapping }) {
  const [filter, setFilter] = useState<Filter>("all");
  const fields = shownFields(mapping);
  const rows = preview.rows.filter((r) => filter === "all" || r.outcome === filter);
  const { added, skipped, invalid } = preview.counts;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="font-medium">
          <WithNumbers
            text={[
              t("{{count}} to add", { count: added }),
              t("{{count}} skipped", { count: skipped }),
              t("{{count}} not imported", { count: invalid }),
            ].join(" · ")}
          />
        </p>
        <Segmented<Filter>
          label={t("Show")}
          onPanel
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: t("All") },
            { value: "added", label: t("To add") },
            { value: "skipped", label: t("Skipped") },
            { value: "invalid", label: t("Not imported") },
          ]}
        />
      </div>
      <div className="max-h-[60vh] overflow-auto">
        <table className="w-full border-collapse text-sm" aria-label={t("Preview")}>
          <thead className="sticky top-0 bg-panel">
            <tr className="text-[13px] text-ink-muted">
              <th scope="col" className={`${HEAD} w-16 rounded-l-lg !text-right`}>
                {t("Line")}
              </th>
              <th scope="col" className={`${HEAD} w-36`}>
                {t("What happens")}
              </th>
              {fields.map((f) => (
                <th
                  key={f}
                  scope="col"
                  className={`${HEAD} ${NUMERIC.has(f) ? "!text-right" : ""}`}
                >
                  {t(FIELD_LABEL[f])}
                </th>
              ))}
              <th scope="col" className={`${HEAD} rounded-r-lg`}>
                {t("Reason")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={fields.length + 3} className={`${CELL} text-ink-muted`}>
                  {t("No rows like this.")}
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.line} className="border-t border-grid/70 first:border-t-0">
                <td className={`${CELL} num text-right text-ink-muted`}>{row.line}</td>
                <td className={CELL}>
                  <span className={`chip ${OUTCOME[row.outcome].chip}`}>
                    {t(OUTCOME[row.outcome].label)}
                  </span>
                </td>
                {fields.map((f) => (
                  <td key={f} className={cellClass(f)}>
                    {shown(f, row.values[f])}
                  </td>
                ))}
                <td className={`${CELL} text-ink-muted`}>
                  <Reason row={row} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
