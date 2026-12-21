import { Link } from "react-router";
import { dateLabel, price } from "../format";
import { t } from "../i18n";
import type { Entry, Source } from "./api";
import { accountName, describe } from "./words";

export const ledgerPath = (account: string) => `/accounting/accounts/${account}`;

/** The invoice or bill as a link, or its label in muted text once it's deleted. */
export function SourceLink({ source }: { source: Source }) {
  if (!source.exists) return <span className="text-ink-muted">{source.label}</span>;
  const path = source.kind === "invoice" ? "/invoices" : "/bills";
  return (
    <Link to={`${path}/${source.id}`} className="link">
      {source.label}
    </Link>
  );
}

const amount = (cents: number) => (cents ? price(cents) : "");
const HEAD = "h-8 bg-mist-tint/60 px-3 font-medium";
const CELL = "px-3 py-1.5";

/** One entry: what happened and when, its source, and its lines in Debit and Credit columns. */
export function EntryTable({ entry }: { entry: Entry }) {
  const sentence = describe(entry);
  const debits = entry.lines.reduce((n, l) => n + l.debit_cents, 0);
  const credits = entry.lines.reduce((n, l) => n + l.credit_cents, 0);
  return (
    <article id={`entry-${entry.id}`} aria-label={sentence} tabIndex={-1} className="scroll-mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          {sentence}
          {entry.reverses_id !== null && (
            <span className="chip bg-marigold-tint text-marigold-text">{t("Reversing")}</span>
          )}
        </p>
        <p className="text-sm text-ink-muted">
          <span className="num">{dateLabel(entry.entry_date)}</span>
          <span aria-hidden="true"> · </span>
          <span className="num">{t("Entry {{id}}", { id: entry.id })}</span>
        </p>
      </div>
      <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm">
        <SourceLink source={entry.source} />
        {entry.reverses_id !== null && (
          <a href={`#entry-${entry.reverses_id}`} className="link">
            {t("Reverses entry {{id}}", { id: entry.reverses_id })}
          </a>
        )}
      </p>
      <table className="mt-3 w-full border-collapse text-sm">
        <thead>
          <tr className="text-[13px] text-ink-muted">
            <th scope="col" className={`${HEAD} rounded-l-lg text-left`}>
              {t("Account")}
            </th>
            <th scope="col" className={`${HEAD} w-36 text-right`}>
              {t("Debit")}
            </th>
            <th scope="col" className={`${HEAD} w-36 rounded-r-lg text-right`}>
              {t("Credit")}
            </th>
          </tr>
        </thead>
        <tbody>
          {entry.lines.map((line, i) => (
            <tr key={i} className="border-t border-grid/70 first:border-t-0">
              <th scope="row" className={`${CELL} text-left font-normal`}>
                <Link to={ledgerPath(line.account)} className="link">
                  {accountName(line.account)}
                </Link>
              </th>
              <td className={`${CELL} num text-right`}>{amount(line.debit_cents)}</td>
              <td className={`${CELL} num text-right`}>{amount(line.credit_cents)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-sea-mist font-semibold">
            <th scope="row" className={`${CELL} text-left`}>
              {t("Total")}
            </th>
            <td className={`${CELL} num text-right`}>{price(debits)}</td>
            <td className={`${CELL} num text-right`}>{price(credits)}</td>
          </tr>
        </tfoot>
      </table>
    </article>
  );
}
