// The import page's parts: the offer to ask the model, the columns and the result. The preview
// table is in PreviewTable.tsx; ImportPage holds the state and the requests.
import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { t } from "../i18n";
import {
  FIELD_LABEL,
  FIELDS,
  KINDS,
  VALUE_CHOICES,
  VALUE_FIELD,
  type Kind,
  type Mapping,
  type Preview,
  type Result,
  withColumn,
} from "./api";

export const PRIVACY =
  "Ordo will send the column names and the first 20 rows to its model (OpenRouter) to work out the columns.";

export const HEAD = "h-8 bg-mist-tint/60 px-3 text-left font-medium";
export const CELL = "px-3 py-2 align-top";

/** A sentence with its numbers in the mono face, as the brand has them. */
export function WithNumbers({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\d[\d.,]*)/).map((part, i) =>
        i % 2 ? (
          <span key={i} className="num">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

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
        {/* Never disabled while busy, so the pressed button keeps its focus; ImportPage ignores a
            press then. */}
        <button
          type="button"
          className="btn btn-primary"
          onClick={onAsk}
          aria-disabled={busy || undefined}
        >
          {busy ? t("Working out the columns…") : t("Work out the columns")}
        </button>
        <button
          type="button"
          className="btn btn-quiet"
          onClick={onSelf}
          aria-disabled={busy || undefined}
        >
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
      <p className="mb-1 font-medium">
        <WithNumbers text={t("{{count}} records added", { count: added })} />
      </p>
      {skipped > 0 && (
        <p className="text-ink-muted">
          <WithNumbers text={t("{{count}} skipped as duplicates", { count: skipped })} />
        </p>
      )}
      {invalid > 0 && (
        <p className="text-ink-muted">
          <WithNumbers text={t("{{count}} rows not imported", { count: invalid })} />
        </p>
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
