import { BookOpen, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { t } from "../i18n";
import { Link } from "react-router";
import { useAddressParams } from "../ui/address";
import { EmptyState, LoadError, Loading } from "../ui/states";
import { useJournal, type JournalFilters } from "./api";
import { EntryTable } from "./EntryTable";
import { ShowMore } from "./ShowMore";
import { ACCOUNTS, accountName, eventsMatching, REVENUE_AND_EXPENSES } from "./words";

const WAIT_MS = 150;

/**
 * A field's text as typed, written to the address once typing has paused for WAIT_MS. When the
 * address changes by anything but this field's own write (a link, Back, Forward), the field shows
 * it. A date field needs it as much as the search: Chrome reports each part as it is typed, and a
 * date field put back to what the address last drew starts its parts over (typing 12 gave 02).
 */
function useSettledText(q: string, settle: (q: string) => void) {
  const [text, setText] = useState(q);
  // The last search this box wrote to the address, or took from it: its own write coming back is
  // not a change from outside, so typing on isn't overwritten by an earlier word.
  const settled = useRef(q);
  useEffect(() => {
    if (q === settled.current) return;
    settled.current = q;
    setText(q);
  }, [q]);
  useEffect(() => {
    if (text === q) return;
    const timer = window.setTimeout(() => {
      settled.current = text;
      settle(text);
    }, WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [text, q, settle]);
  return [text, setText] as const;
}

const MAX_ID = 2 ** 31 - 1;
const validEntry = (text: string) =>
  /^\d{1,10}$/.test(text) && Number(text) >= 1 && Number(text) <= MAX_ID;

/** The Journal's filters, kept in the address so a refresh or a link keeps them. */
function useFilters() {
  const [params, change] = useAddressParams();
  const filters = {
    account: params.get("account") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    q: params.get("q") ?? "",
    entry: params.get("entry") ?? "",
  };
  const set = (name: keyof typeof filters, value: string) =>
    change((next) => {
      if (value) next.set(name, value);
      else next.delete(name);
    });
  return [filters, set] as const;
}

/** A filter with its label above it; the label holds only its own words, so they are the field's name. */
function Labelled({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-medium text-ink-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

export function JournalPage() {
  const [filters, set] = useFilters();
  const [search, setSearch] = useSettledText(filters.q, (q) => set("q", q));
  const [from, setFrom] = useSettledText(filters.from, (day) => set("from", day));
  const [to, setTo] = useSettledText(filters.to, (day) => set("to", day));
  const query: JournalFilters = { ...filters, events: eventsMatching(filters.q) };
  // The server refuses a To before the From, so the page says so and asks for nothing until it's put right.
  const backwards = filters.from !== "" && filters.to !== "" && filters.to < filters.from;
  // The server refuses an entry that isn't a whole number from 1 to what its database holds, and no entry
  // is such a number's: say so, and ask for nothing.
  const noEntry = filters.entry !== "" && !validEntry(filters.entry);
  const journal = useJournal(query, !backwards && !noEntry);
  const id = useId();
  const filtered = Object.values(filters).some(Boolean);

  return (
    <>
      <section className="panel mb-4 flex flex-wrap items-end gap-3" aria-label={t("Filters")}>
        <div className="relative w-80 max-w-full">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            type="search"
            aria-label={t("Search the journal")}
            placeholder={t("Search the journal")}
            className="input pl-9 !text-[15px]"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Labelled id={`${id}-account`} label={t("Account")}>
          <select
            id={`${id}-account`}
            className="input !w-56 !text-[15px]"
            value={filters.account}
            onChange={(e) => set("account", e.target.value)}
          >
            <option value="">{t("All accounts")}</option>
            {ACCOUNTS.map((key) => (
              <option key={key} value={key}>
                {accountName(key)}
              </option>
            ))}
            {/* What the Balance sheet's Profit to date adds up: Revenue and every expense. */}
            <option value={REVENUE_AND_EXPENSES}>{t("Revenue and expenses")}</option>
          </select>
        </Labelled>
        {/* Each field's min or max is the other's text as typed, not what the address has drawn: the
            address comes a pause later, and Chrome starts a date field's parts over when its min
            or max changes while it is being typed in. */}
        <Labelled id={`${id}-from`} label={t("From")}>
          <input
            id={`${id}-from`}
            type="date"
            className="input !w-44 !text-[15px]"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Labelled>
        <Labelled id={`${id}-to`} label={t("To")}>
          <input
            id={`${id}-to`}
            type="date"
            className="input !w-44 !text-[15px]"
            value={to}
            min={from || undefined}
            aria-invalid={backwards || undefined}
            aria-describedby={backwards ? `${id}-to-error` : undefined}
            onChange={(e) => setTo(e.target.value)}
          />
          {backwards && (
            <p id={`${id}-to-error`} className="text-[13px] font-medium text-raspberry-strong">
              {t("Choose a date on or after the From date")}
            </p>
          )}
        </Labelled>
      </section>

      {filters.entry !== "" && (
        <p className="mb-4 text-sm text-ink-muted">
          {t("Showing only entry {{id}}", { id: filters.entry })}{" "}
          <Link to="/accounting/journal" className="link">
            {t("Show every entry")}
          </Link>
        </p>
      )}

      {backwards || noEntry ? (
        <section className="panel">
          <EmptyState icon={Search} message={t("No entries match these filters.")} />
        </section>
      ) : (
        <Entries journal={journal} filtered={filtered} />
      )}
    </>
  );
}

/** The entries the filters find, a page at a time; what's shown stays when loading again fails. */
function Entries({
  journal,
  filtered,
}: {
  journal: ReturnType<typeof useJournal>;
  filtered: boolean;
}) {
  if (journal.isPending) return <Loading />;
  if (journal.data === undefined) return <LoadError error={journal.error} />;
  const shown = journal.data.pages.flatMap((page) => page.entries);
  // The newest page's total: entries added since the first page was read count too.
  const total = journal.data.pages.at(-1)?.total ?? 0;
  if (total === 0)
    return (
      <section className="panel">
        <EmptyState
          icon={filtered ? Search : BookOpen}
          message={filtered ? t("No entries match these filters.") : t("No entries yet.")}
        />
      </section>
    );
  return (
    <>
      <ol className="flex flex-col gap-4" aria-label={t("Journal")}>
        {shown.map((entry) => (
          <li key={entry.id} className="panel">
            <EntryTable entry={entry} />
          </li>
        ))}
      </ol>
      <ShowMore
        shown={shown.length}
        total={total}
        more={journal.hasNextPage}
        loading={journal.isFetchingNextPage}
        onMore={journal.fetchNextPage}
      />
    </>
  );
}
