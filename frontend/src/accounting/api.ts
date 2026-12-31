import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { AgedBalances } from "./agedBalances";
import type { BalanceSheet } from "./balanceSheet";
import type { MonthFigures } from "./profitLoss";

export type Line = { account: string; debit_cents: number; credit_cents: number };

/** The invoice or bill an entry came from; `exists` is false once it's deleted. */
export type Source = { kind: "invoice" | "bill"; id: number; label: string; exists: boolean };

export type Entry = {
  id: number;
  entry_date: string;
  event: string;
  reverses_id: number | null;
  created_at: string;
  created_by: string | null;
  lines: Line[];
  source: Source;
};

export type JournalPage = { total: number; entries: Entry[] };

/** One line of a ledger, with its entry's details and the account's balance after it. */
export type LedgerLine = Pick<Entry, "id" | "entry_date" | "event" | "reverses_id" | "source"> & {
  line_id: number;
  debit_cents: number;
  credit_cents: number;
  balance_cents: number;
};

export type Ledger = {
  account: string;
  on: string;
  balance_cents: number;
  months: { month: string; balance_cents: number }[];
  total: number;
  lines: LedgerLine[];
};

/** The Journal's filters; an empty one keeps every entry. `events` widens a search. */
export type JournalFilters = {
  account: string;
  from: string;
  to: string;
  q: string;
  /** One entry's id: only that entry, with the other filters still applied. */
  entry: string;
  events: string[];
};

/** The query string, leaving out what's empty. */
function query(params: Record<string, string | number>) {
  const kept = Object.entries(params).filter(([, v]) => v !== "");
  return new URLSearchParams(kept.map(([k, v]) => [k, String(v)])).toString();
}

/** Where a page starts: right after the last item shown, so one added meanwhile can't shift it. A ledger line also names its line (`line_id`), as an entry can have two on one account. */
type Cursor = { date: string; id: number; line?: number } | null;

/** The item to start after, and no more once a page came back empty or everything is shown. */
function nextAfter<P extends { total: number }, Item extends { id: number; entry_date: string }>(
  items: (page: P) => Item[],
) {
  return (last: P, all: P[]): Cursor | undefined => {
    const loaded = all.reduce((n, page) => n + items(page).length, 0);
    const tail = items(last).at(-1);
    if (!tail || loaded >= last.total) return undefined;
    const line = "line_id" in tail ? Number(tail.line_id) : undefined;
    return { date: tail.entry_date, id: tail.id, line };
  };
}

/** The Journal, 50 entries at a time: fetchNextPage() adds the next 50. Nothing is asked while `enabled` is false. */
export function useJournal(filters: JournalFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["accounting", "journal", filters],
    enabled,
    queryFn: ({ pageParam }) =>
      api.get<JournalPage>(
        `/accounting/journal?${query({
          account: filters.account,
          from: filters.from,
          to: filters.to,
          q: filters.q.trim(),
          entry: filters.entry,
          events: filters.q.trim() ? filters.events.join(",") : "",
          before_date: pageParam?.date ?? "",
          before_id: pageParam?.id ?? "",
        })}`,
      ),
    initialPageParam: null as Cursor,
    getNextPageParam: nextAfter((page: JournalPage) => page.entries),
  });
}

/** An account's ledger up to today, 50 lines at a time. */
export function useLedger(account: string) {
  return useInfiniteQuery({
    queryKey: ["accounting", "ledger", account],
    queryFn: ({ pageParam }) =>
      api.get<Ledger>(
        `/accounting/accounts/${encodeURIComponent(account)}/ledger?${query({
          before_date: pageParam?.date ?? "",
          before_id: pageParam?.id ?? "",
          before_line: pageParam?.line ?? "",
        })}`,
      ),
    initialPageParam: null as Cursor,
    getNextPageParam: nextAfter((page: Ledger) => page.lines),
  });
}

/** Every entry one invoice or bill made, newest first, 100 at a time: fetchNextPage() adds the next 100. */
export function useSourceEntries(kind: Source["kind"], id: number) {
  return useInfiniteQuery({
    queryKey: ["accounting", "source", kind, id],
    queryFn: ({ pageParam }) =>
      api.get<JournalPage>(
        `/accounting/journal?${query({
          kind,
          id,
          limit: 100,
          before_date: pageParam?.date ?? "",
          before_id: pageParam?.id ?? "",
        })}`,
      ),
    initialPageParam: null as Cursor,
    getNextPageParam: nextAfter((page: JournalPage) => page.entries),
  });
}

/** The balance sheet's 12 days, ending today, in one request: moving the slider asks for nothing. */
export function useBalanceSheet() {
  return useQuery({
    queryKey: ["accounting", "balance-sheet"],
    queryFn: () => api.get<BalanceSheet>("/accounting/balance-sheet"),
  });
}

/** Both views of Aged balances at the end of `on`; a new day keeps the last answer drawn while it loads. */
export function useAgedBalances(on: string) {
  return useQuery({
    queryKey: ["accounting", "aged-balances", on],
    queryFn: () => api.get<AgedBalances>(`/accounting/aged-balances?${query({ on })}`),
    placeholderData: keepPreviousData,
  });
}

/** Each month's revenue and expenses by category, from `from` to `to` (YYYY-MM), both included. */
export function useProfitLoss(from: string, to: string) {
  return useQuery({
    queryKey: ["accounting", "profit-and-loss", from, to],
    queryFn: () => api.get<MonthFigures[]>(`/accounting/profit-and-loss?${query({ from, to })}`),
  });
}
