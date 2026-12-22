import { BookOpen, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { t } from "../i18n";
import { EmptyState, LoadError, Loading } from "../ui/states";
import { useJournal, type JournalFilters } from "./api";
import { EntryTable } from "./EntryTable";
import { ShowMore } from "./ShowMore";
import { ACCOUNTS, accountName, eventsMatching } from "./words";

const WAIT_MS = 150;

/** The search as typed, written to the address once typing has paused for WAIT_MS. */
function useSettledSearch(q: string, settle: (q: string) => void) {
  const [text, setText] = useState(q);
  useEffect(() => {
    if (text === q) return;
    const timer = window.setTimeout(() => settle(text), WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [text, q, settle]);
  return [text, setText] as const;
}

/**
 * The Journal's filters, kept in the address so a refresh or a link keeps them.
 * setSearchParams starts from the params of the last render, so a second change made before the
 * page draws the first would drop it. What's been written waits in `pending` until the address has it.
 */
function useFilters() {
  const [params, setParams] = useSearchParams();
  const pending = useRef<URLSearchParams | null>(null);
  useEffect(() => {
    pending.current = null;
  }, [params]);
  const filters = {
    account: params.get("account") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    q: params.get("q") ?? "",
  };
  const set = (name: keyof typeof filters, value: string) => {
    const next = new URLSearchParams(pending.current ?? params);
    if (value) next.set(name, value);
    else next.delete(name);
    pending.current = next;
    setParams(next, { replace: true });
  };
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
  const [search, setSearch] = useSettledSearch(filters.q, (q) => set("q", q));
  const query: JournalFilters = { ...filters, events: eventsMatching(filters.q) };
  const journal = useJournal(query);
  const id = useId();
  const filtered = Object.values(filters).some(Boolean);

  const pages = journal.data?.pages ?? [];
  const shown = pages.flatMap((page) => page.entries);
  const total = pages[0]?.total ?? 0;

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
          </select>
        </Labelled>
        <Labelled id={`${id}-from`} label={t("From")}>
          <input
            id={`${id}-from`}
            type="date"
            className="input !w-44 !text-[15px]"
            value={filters.from}
            onChange={(e) => set("from", e.target.value)}
          />
        </Labelled>
        <Labelled id={`${id}-to`} label={t("To")}>
          <input
            id={`${id}-to`}
            type="date"
            className="input !w-44 !text-[15px]"
            value={filters.to}
            onChange={(e) => set("to", e.target.value)}
          />
        </Labelled>
      </section>

      {journal.isPending ? (
        <Loading />
      ) : journal.isError ? (
        <LoadError error={journal.error} />
      ) : total === 0 ? (
        <section className="panel">
          <EmptyState
            icon={filtered ? Search : BookOpen}
            message={filtered ? t("No entries match these filters.") : t("No entries yet.")}
          />
        </section>
      ) : (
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
            loading={journal.isFetchingNextPage}
            onMore={journal.fetchNextPage}
          />
        </>
      )}
    </>
  );
}
