// The import page's parts: the offer to ask the model, the columns, the preview table and the
// result. ImportPage holds the state and the requests.
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { dateLabel, money, percent, price } from "../format";
import { t } from "../i18n";
import { Segmented } from "../ui/fields";
import {
  FIELD_LABEL,
  FIELDS,
  KINDS,
  VALUE_CHOICES,
  VALUE_FIELD,
  type Kind,
  type Mapping,
  type Outcome,
  type Preview,
  type PreviewRow,
  type Result,
  withColumn,
} from "./api";

export const PRIVACY =
  "Ordo will send the column names and the first 20 rows to its model (OpenRouter) to work out the columns.";

const HEAD = "h-8 bg-mist-tint/60 px-3 text-left font-medium";
const CELL = "px-3 py-2 align-top";

export function Labelled({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-medium text-ink-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

export function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} tabIndex={-1} className="mb-3">
      {children}
    </h2>
  );
}

export function Notice({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "alert";
}) {
  const colours =
    tone === "alert" ? "bg-raspberry-tint text-raspberry-strong" : "bg-cerulean-tint text-ink";
  return (
    <p
      role={tone === "alert" ? "alert" : undefined}
      className={`rounded-lg px-3 py-2 text-sm ${colours}`}
    >
      {children}
    </p>
  );
}

/** The offer for columns the fixed rules don't settle: ask the model, after saying what it gets. */
export function ModelOffer({
  busy,
  onAsk,
  onSelf,
}: {
  busy: boolean;
  onAsk: () => void;
  onSelf: () => void;
}) {
  return (
    <section className="panel mb-4" aria-labelledby="import-model">
      <SectionHeading id="import-model">{t("Ordo doesn't know these columns")}</SectionHeading>
      <p className="mb-4 max-w-2xl">{t(PRIVACY)}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={onAsk} disabled={busy}>
          {busy ? t("Working out the columns…") : t("Work out the columns")}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onSelf} disabled={busy}>
          {t("Map the columns myself")}
        </button>
      </div>
    </section>
  );
}

const AMOUNTS: { value: Mapping["amounts"]; label: string }[] = [
  { value: "dot", label: "1,234.56" },
  { value: "comma", label: "1.234,56" },
];
const DATES: { value: Mapping["dates"]; label: string }[] = [
  { value: "iso", label: "2026-12-27" },
  { value: "dmy", label: "27.12.2026" },
  { value: "mdy", label: "12/27/2026" },
];

function Styles({ mapping, onChange }: { mapping: Mapping; onChange: (m: Mapping) => void }) {
  const id = useId();
  const money = mapping.kind === "deals" || mapping.kind === "products";
  if (!money) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-4">
      <Labelled id={`${id}-amounts`} label={t("Amounts are written like")}>
        <select
          id={`${id}-amounts`}
          className="input !w-44"
          value={mapping.amounts}
          onChange={(e) => onChange({ ...mapping, amounts: e.target.value as Mapping["amounts"] })}
        >
          {AMOUNTS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Labelled>
      {mapping.kind === "deals" && (
        <Labelled id={`${id}-dates`} label={t("Dates are written like")}>
          <select
            id={`${id}-dates`}
            className="input !w-44"
            value={mapping.dates}
            onChange={(e) => onChange({ ...mapping, dates: e.target.value as Mapping["dates"] })}
          >
            {DATES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Labelled>
      )}
    </div>
  );
}

/** A box for each stage or status the file writes in a way Ordo doesn't know. */
function OpenValues({
  preview,
  mapping,
  onValue,
}: {
  preview: Preview;
  mapping: Mapping;
  onValue: (text: string, to: string) => void;
}) {
  const id = useId();
  const which = VALUE_FIELD[mapping.kind];
  const open = which ? (preview.open[which] ?? []) : [];
  const chosen = which ? (mapping.values[which] ?? {}) : {};
  if (!which || (open.length === 0 && Object.keys(chosen).length === 0)) return null;
  const texts = [...new Set([...Object.keys(chosen), ...open])];
  return (
    <div className="mt-5">
      <h3 className="mb-2 font-semibold">
        {which === "stage" ? t("Stages Ordo doesn't know") : t("Statuses Ordo doesn't know")}
      </h3>
      <div className="flex flex-wrap gap-4">
        {texts.map((text, i) => (
          <Labelled key={text} id={`${id}-${i}`} label={text}>
            <select
              id={`${id}-${i}`}
              className="input !w-48"
              value={chosen[text] ?? ""}
              onChange={(e) => onValue(text, e.target.value)}
            >
              <option value="">{t("Choose…")}</option>
              {VALUE_CHOICES[which].map((o) => (
                <option key={o.value} value={o.value}>
                  {t(o.label)}
                </option>
              ))}
            </select>
          </Labelled>
        ))}
      </div>
    </div>
  );
}

/** The kind, a box per column, how amounts and dates are written, and the open stages or statuses. */
export function Columns({
  preview,
  onKind,
  onMapping,
  onValue,
}: {
  preview: Preview;
  onKind: (kind: Kind) => void;
  onMapping: (mapping: Mapping) => void;
  onValue: (text: string, to: string) => void;
}) {
  const id = useId();
  const mapping = preview.mapping;
  return (
    <section className="panel mb-4" aria-labelledby="import-columns">
      <SectionHeading id="import-columns">{t("Columns")}</SectionHeading>
      {preview.hints.length > 0 && (
        <div className="mb-4 flex flex-col gap-2">
          {preview.hints.map((hint) => (
            <Notice key={hint}>{t(hint)}</Notice>
          ))}
        </div>
      )}
      <Labelled id={`${id}-kind`} label={t("Kind of record")}>
        <select
          id={`${id}-kind`}
          className="input !w-56"
          value={mapping?.kind ?? ""}
          onChange={(e) => onKind(e.target.value as Kind)}
        >
          {!mapping && <option value="">{t("Choose…")}</option>}
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {t(k.label)}
            </option>
          ))}
        </select>
      </Labelled>
      {!mapping ? (
        <p className="mt-3 text-ink-muted">{t("Choose the kind of record to map the columns.")}</p>
      ) : (
        <>
          <ColumnTable preview={preview} mapping={mapping} onMapping={onMapping} />
          <Styles mapping={mapping} onChange={onMapping} />
          <OpenValues preview={preview} mapping={mapping} onValue={onValue} />
        </>
      )}
    </section>
  );
}

function ColumnTable({
  preview,
  mapping,
  onMapping,
}: {
  preview: Preview;
  mapping: Mapping;
  onMapping: (m: Mapping) => void;
}) {
  const id = useId();
  const choose = (index: number, field: string) =>
    onMapping(withColumn(mapping, index, field || null));
  return (
    <table className="mt-4 w-full border-collapse text-sm">
      <thead>
        <tr className="text-[13px] text-ink-muted">
          <th scope="col" className={`${HEAD} w-1/4 rounded-l-lg`}>
            {t("Column")}
          </th>
          <th scope="col" className={`${HEAD} w-64`}>
            {t("Goes to")}
          </th>
          <th scope="col" className={`${HEAD} rounded-r-lg`}>
            {t("First values")}
          </th>
        </tr>
      </thead>
      <tbody>
        {preview.columns.map((column, i) => (
          <tr key={i} className="border-t border-grid/70 first:border-t-0">
            <th scope="row" className={`${CELL} text-left font-medium`}>
              <label htmlFor={`${id}-${i}`}>{column || t("(No name)")}</label>
            </th>
            <td className={CELL}>
              <select
                id={`${id}-${i}`}
                className="input !py-1.5 !text-[15px]"
                value={mapping.columns[i] ?? ""}
                onChange={(e) => choose(i, e.target.value)}
              >
                <option value="">{t("Don't import")}</option>
                {FIELDS[mapping.kind].map((f) => (
                  <option key={f} value={f}>
                    {t(FIELD_LABEL[f])}
                  </option>
                ))}
              </select>
            </td>
            <td className={`${CELL} max-w-xs break-words text-ink-muted`}>
              {(preview.examples[i] ?? []).join(" · ")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// The preview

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
          {t("{{count}} to add", { count: added })} · {t("{{count}} skipped", { count: skipped })} ·{" "}
          {t("{{count}} not imported", { count: invalid })}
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
              <th scope="col" className={`${HEAD} w-16 rounded-l-lg`}>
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
            {rows.map((row) => (
              <tr key={row.line} className="border-t border-grid/70 first:border-t-0">
                <td className={`${CELL} num text-ink-muted`}>{row.line}</td>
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

// The result

const OPEN_LIST: Record<Kind, string> = {
  organizations: "Open the organizations",
  contacts: "Open the contacts",
  deals: "Open the deals",
  products: "Open the products",
};

export function ResultPanel({
  kind,
  result,
  onMore,
}: {
  kind: Kind;
  result: Result;
  onMore: () => void;
}) {
  const path = KINDS.find((k) => k.value === kind)?.path ?? "/";
  const { added, skipped, invalid } = result.counts;
  return (
    <section className="panel" aria-labelledby="import-result">
      <SectionHeading id="import-result">{t("Import finished")}</SectionHeading>
      <p className="mb-1 font-medium">{t("{{count}} records added", { count: added })}</p>
      {skipped > 0 && (
        <p className="text-ink-muted">{t("{{count}} skipped as duplicates", { count: skipped })}</p>
      )}
      {invalid > 0 && (
        <p className="text-ink-muted">{t("{{count}} rows not imported", { count: invalid })}</p>
      )}
      <ul className="mt-4 max-h-72 overflow-auto" aria-label={t("Added")}>
        {result.added.map((a) => (
          <li key={a.id} className="py-0.5">
            <Link className="link" to={`${path}/${a.id}`}>
              {a.name}
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link className="btn btn-primary" to={path}>
          {t(OPEN_LIST[kind])}
        </Link>
        <button type="button" className="btn btn-quiet" onClick={onMore}>
          {t("Import more")}
        </button>
      </div>
    </section>
  );
}
