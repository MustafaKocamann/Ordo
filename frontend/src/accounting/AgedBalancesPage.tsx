import { ChevronRight, Landmark } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { dateLabel, price, today } from "../format";
import { t } from "../i18n";
import { useAddressParams } from "../ui/address";
import { EmptyState, LoadError, Loading } from "../ui/states";
import {
  BUCKETS,
  bucketName,
  dayFor,
  longest,
  rowName,
  viewFor,
  writeDay,
  writeView,
  type AgedRow,
  type AgedView,
  type Figures,
  type View,
} from "./agedBalances";
import { AgedBalancesBar, BucketDot } from "./AgedBalancesBar";
import { useAgedBalances } from "./api";
import { AccountingShell } from "./pages";

const VIEWS: Record<View, () => string> = {
  receivable: () => t("What customers owe us"),
  payable: () => t("What we owe suppliers"),
};

const CAPTIONS: Record<View, (date: string) => string> = {
  receivable: (date) => t("What customers owe us at the end of {{date}}", { date }),
  payable: (date) => t("What we owe suppliers at the end of {{date}}", { date }),
};

const EMPTY: Record<View, () => string> = {
  receivable: () => t("No customer owed us anything at the end of this day."),
  payable: () => t("We owed no supplier anything at the end of this day."),
};

const NUM = "px-3 py-2 num text-right whitespace-nowrap";

/** The view and the day. Each change starts from what the address last asked for. */
function Controls({
  view,
  on,
  now,
  onView,
  onDay,
}: {
  view: View;
  on: string;
  now: string;
  onView: (view: View) => void;
  onDay: (day: string) => void;
}) {
  // What's typed stays in the field while it isn't a day the page shows yet (a year typed digit by
  // digit reads 0002, then 0020), and the field follows the address when the address moves.
  const [typed, setTyped] = useState(on);
  const [shown, setShown] = useState(on);
  if (shown !== on) {
    setShown(on);
    setTyped(on);
  }
  const later = typed > now;
  // Today does something unless the page is on today and the field shows it.
  const onToday = on === now && typed === now;
  return (
    // Aligned at the top, each control under its label, so the day's message below it moves nothing.
    <section className="panel mb-4 flex flex-wrap items-start gap-x-6 gap-y-3">
      <div className="flex flex-col gap-1">
        <span id="aged-balances-view" className="text-[13px] font-medium text-ink-muted">
          {t("View")}
        </span>
        <div role="group" aria-labelledby="aged-balances-view" className="seg on-panel">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => onView(v)}>
              {VIEWS[v]()}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="aged-balances-day" className="text-[13px] font-medium text-ink-muted">
          {t("Day")}
        </label>
        <div className="flex items-center gap-2">
          <input
            id="aged-balances-day"
            type="date"
            className="input !w-44 !text-[15px]"
            value={typed}
            max={now}
            aria-invalid={later || undefined}
            aria-describedby={later ? "aged-balances-day-error" : undefined}
            onChange={(e) => {
              // Chrome reports "" while a part of the day is cleared, so an empty field asks for
              // nothing and isn't refilled under the typing; Today brings it back.
              const day = e.target.value;
              setTyped(day);
              if (day !== "" && dayFor(day, now) === day) onDay(day);
            }}
          />
          <button
            type="button"
            className="btn btn-secondary"
            aria-disabled={onToday || undefined}
            onClick={() => {
              setTyped(now);
              onDay(now);
            }}
          >
            {t("Today")}
          </button>
        </div>
        {later && (
          <p id="aged-balances-day-error" className="text-[13px] font-medium text-raspberry-strong">
            {t("Choose a day up to today")}
          </p>
        )}
      </div>
    </section>
  );
}

/** A row's five buckets and its total, to the cent so they visibly add up; a zero is muted. */
function Amounts({ figures }: { figures: Figures }) {
  return (
    <>
      {BUCKETS.map((key) => (
        <td key={key} className={`${NUM} ${figures.buckets[key] ? "" : "text-ink-muted"}`}>
          {price(figures.buckets[key])}
        </td>
      ))}
      <td className={`${NUM} font-semibold`}>{price(figures.total_cents)}</td>
    </>
  );
}

/** An open row's invoices or bills on the day, each linked to its page. */
function Documents({ row, view, id }: { row: AgedRow; view: View; id: string }) {
  const name = rowName(row);
  return (
    <tr id={id} className="bg-page/60">
      <td colSpan={BUCKETS.length + 2} className="px-3 pt-1 pb-3">
        {/* Fixed columns, so two open rows' documents line up. */}
        <table className="w-full table-fixed border-collapse text-[13px]">
          <colgroup>
            <col className="w-[24%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
            <col className="w-[16%]" />
            <col className="w-[20%]" />
          </colgroup>
          <caption className="sr-only">
            {view === "receivable"
              ? t("Open invoices: {{name}}", { name })
              : t("Open bills: {{name}}", { name })}
          </caption>
          <thead className="text-ink-muted">
            <tr>
              <th scope="col" className="px-3 py-1.5 text-left font-medium">
                {view === "receivable" ? t("Invoice") : t("Bill")}
              </th>
              <th scope="col" className="px-3 py-1.5 text-left font-medium">
                {t("Date")}
              </th>
              <th scope="col" className="px-3 py-1.5 text-left font-medium">
                {t("Due date")}
              </th>
              <th scope="col" className="px-3 py-1.5 text-right font-medium">
                {t("Days overdue")}
              </th>
              <th scope="col" className="px-3 py-1.5 text-right font-medium">
                {t("Amount")}
              </th>
            </tr>
          </thead>
          <tbody>
            {row.documents.map((d) => (
              <tr key={`${d.kind}-${d.id}`} className="border-t border-grid/70">
                <td className="px-3 py-1.5">
                  <Link to={`/${d.kind}s/${d.id}`} className="link num">
                    {d.label}
                  </Link>
                </td>
                <td className="px-3 py-1.5 num">{dateLabel(d.issue_date)}</td>
                <td className="px-3 py-1.5 num">{dateLabel(d.due_date)}</td>
                <td className="px-3 py-1.5 text-right">
                  {d.amount_cents < 0 ? (
                    <span className="text-ink-muted">{t("Paid ahead")}</span>
                  ) : d.days_overdue > 0 ? (
                    <span className="num">{d.days_overdue}</span>
                  ) : (
                    <span className="text-ink-muted">{bucketName("not_due")}</span>
                  )}
                </td>
                <td className="px-3 py-1.5 num text-right">{price(d.amount_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </td>
    </tr>
  );
}

/** One view: a row per organization or supplier, oldest unpaid debt first, and the total row. */
function Report({ data, view, on }: { data: AgedView; view: View; on: string }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (data.rows.length === 0)
    return (
      <section className="panel">
        <EmptyState icon={Landmark} message={EMPTY[view]()} />
      </section>
    );
  const most = longest(data);
  return (
    // What no longer fits (a narrow window, Copilot open) scrolls sideways inside the panel.
    <section className="panel overflow-x-auto">
      <table className="w-full min-w-[52rem] border-collapse text-sm">
        <caption className="mb-3 text-left text-base font-semibold">
          {CAPTIONS[view](dateLabel(on))}
        </caption>
        <thead>
          <tr className="text-[13px] text-ink-muted">
            <th scope="col" className="w-[30%] px-3 py-2 text-left font-medium">
              {view === "receivable" ? t("Organization") : t("Supplier")}
            </th>
            {BUCKETS.map((key) => (
              <th key={key} scope="col" className="px-3 py-2 text-right font-medium">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <BucketDot bucket={key} />
                  {bucketName(key)}
                </span>
              </th>
            ))}
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t("Total")}
            </th>
          </tr>
        </thead>
        {data.rows.map((row, i) => {
          const key = `${view}:${row.key}`;
          const id = `aged-balances-${view}-${i}`;
          const expanded = open[key] ?? false;
          return (
            <tbody key={key} className="border-t border-grid/70">
              <tr>
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={expanded ? id : undefined}
                    onClick={() => setOpen((o) => ({ ...o, [key]: !expanded }))}
                    className="inline-flex items-center gap-1 rounded text-left font-semibold"
                  >
                    <ChevronRight
                      size={16}
                      aria-hidden="true"
                      className={`shrink-0 text-ink-muted transition-transform ${expanded ? "rotate-90" : ""}`}
                    />
                    <span className={row.name === null ? "italic" : ""}>{rowName(row)}</span>
                  </button>
                  <AgedBalancesBar name={rowName(row)} figures={row} longest={most} />
                </th>
                <Amounts figures={row} />
              </tr>
              {expanded && <Documents row={row} view={view} id={id} />}
            </tbody>
          );
        })}
        <tfoot className="border-t-2 border-sea-mist">
          <tr className="font-semibold">
            <th scope="row" className="px-3 py-2 text-left font-semibold">
              {t("Total")}
            </th>
            <Amounts figures={data.totals} />
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/** Aged balances: the view and the day in the address, and what each customer or supplier owes. */
export function AgedBalancesPage() {
  const [params, edit] = useAddressParams();
  const now = today();
  const view = viewFor(params.get("view"));
  const on = dayFor(params.get("on"), now);
  const q = useAgedBalances(on);
  return (
    <AccountingShell
      page="aged-balances"
      sub={t(
        "What customers owe us and what we owe suppliers, by how long each invoice or bill has been past due.",
      )}
    >
      <Controls
        view={view}
        on={on}
        now={now}
        onView={(v) => edit((address) => writeView(address, v))}
        onDay={(day) => edit((address) => writeDay(address, day, now))}
      />
      {q.data === undefined ? (
        q.isPending ? (
          <Loading />
        ) : (
          <LoadError error={q.error} />
        )
      ) : (
        <div aria-busy={q.isPlaceholderData || undefined}>
          <Report key={view} data={q.data[view]} view={view} on={q.data.on} />
        </div>
      )}
    </AccountingShell>
  );
}
