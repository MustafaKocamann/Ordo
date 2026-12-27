import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingFn,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, MoreHorizontal, Search, X, type LucideIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { compareText, fold } from "../format";
import { t } from "../i18n";
import { useAddressParams } from "./address";
import { EmptyState } from "./states";

/** Each list's own sentences, whole, so the Turkish can be worded freely. */
const TEXT = {
  deals: (q: string) => ({
    search: t("Search deals"),
    none: t("No deals yet."),
    match: t('No deals match "{{q}}".', { q }),
    filter: t("No deals match this filter."),
  }),
  contacts: (q: string) => ({
    search: t("Search contacts"),
    none: t("No contacts yet."),
    match: t('No contacts match "{{q}}".', { q }),
    filter: t("No contacts match this filter."),
  }),
  organizations: (q: string) => ({
    search: t("Search organizations"),
    none: t("No organizations yet."),
    match: t('No organizations match "{{q}}".', { q }),
    filter: t("No organizations match this filter."),
  }),
  products: (q: string) => ({
    search: t("Search products"),
    none: t("No products yet."),
    match: t('No products match "{{q}}".', { q }),
    filter: t("No products match this filter."),
  }),
  quotes: (q: string) => ({
    search: t("Search quotes"),
    none: t("No quotes yet."),
    match: t('No quotes match "{{q}}".', { q }),
    filter: t("No quotes match this filter."),
  }),
  invoices: (q: string) => ({
    search: t("Search invoices"),
    none: t("No invoices yet."),
    match: t('No invoices match "{{q}}".', { q }),
    filter: t("No invoices match this filter."),
  }),
  bills: (q: string) => ({
    search: t("Search bills"),
    none: t("No bills yet."),
    match: t('No bills match "{{q}}".', { q }),
    filter: t("No bills match this filter."),
  }),
};

/** Numbers by size; everything else in the alphabet's order (Ç after C, Ş after S), not by character code. */
const byAlphabet: SortingFn<unknown> = (a, b, id) => {
  const x = a.getValue(id);
  const y = b.getValue(id);
  return typeof x === "number" && typeof y === "number"
    ? x - y
    : compareText(String(x ?? ""), String(y ?? ""));
};

export type TableColumn<T> = ColumnDef<T, unknown> & {
  /** numeric: right-aligned money or counts; mono: an ID in the first column, such as Q-0004. */
  meta?: { numeric?: boolean; mono?: boolean; width?: string };
};

/**
 * The one table: search across text columns, click a heading to sort, search and sort kept in
 * the URL. The first column links to the record; each row has a "⋯" menu with Edit and Delete.
 */
export function DataTable<T extends { id: number; name: string }>({
  rows,
  columns,
  noun,
  icon,
  hrefFor,
  defaultSort,
  onEdit,
  onDelete,
  newAction,
  toolbar,
  filtered = false,
  onClearFilter,
}: {
  rows: T[];
  columns: TableColumn<T>[];
  noun: keyof typeof TEXT;
  icon: LucideIcon;
  hrefFor: (row: T) => string;
  defaultSort: { id: string; desc?: boolean };
  onEdit: (row: T) => void;
  /** `focusAfter` is for ConfirmDelete's `focusAfterDelete`. */
  onDelete: (row: T, focusAfter: () => HTMLElement | null) => void;
  newAction: ReactNode;
  toolbar?: ReactNode;
  /** True when a filter outside the table (like status) is narrowing the rows. */
  filtered?: boolean;
  onClearFilter?: () => void;
}) {
  const [params, changeAddress] = useAddressParams();
  const navigate = useNavigate();
  const q = params.get("q") ?? "";
  const sortId = params.get("sort") ?? defaultSort.id;
  const desc = params.has("dir") ? params.get("dir") === "desc" : !!defaultSort.desc;
  const sorting: SortingState = useMemo(() => [{ id: sortId, desc }], [sortId, desc]);
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  // Edit and Delete open their dialog once the row's menu has closed and given focus back to its
  // "⋯" button, so the dialog's Cancel and Esc send focus there. Opened straight from the menu
  // item, the dialog could take the item, which then went, as the button that opened it.
  const afterMenu = useRef<(() => void) | null>(null);

  // Applied at once, not as a transition: the search box shows the address, and a transition
  // held back by other renders (lists refreshing after a save) left the box and the rows a step behind.
  const change = (edit: (next: URLSearchParams) => void) =>
    changeAddress(edit, { flushSync: true });

  const update = (changes: Record<string, string | null>) =>
    change((next) => {
      for (const [k, v] of Object.entries(changes)) {
        if (v === null || v === "") next.delete(k);
        else next.set(k, v);
      }
    });

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, globalFilter: q },
    getRowId: (row) => String(row.id),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    globalFilterFn: (row, columnId, query: string) =>
      fold(String(row.getValue(columnId) ?? "")).includes(fold(query.trim())),
    sortingFns: { text: byAlphabet },
    defaultColumn: { sortingFn: byAlphabet as SortingFn<T> },
    getColumnCanGlobalFilter: (column) => column.columnDef.enableGlobalFilter !== false,
    sortDescFirst: false,
  });
  const visible = table.getRowModel().rows;
  const text = TEXT[noun](q);

  // After a delete, focus moves to the row now in the deleted one's place (the one before it if
  // that was the last), or to the search box once none is left. Until the refreshed list is
  // drawn the deleted row's link is still there, so it answers null and ConfirmDelete waits.
  const focusAfterDeleting = (index: number) => {
    const links = () => bodyRef.current?.querySelectorAll<HTMLElement>("tr td:first-child a") ?? [];
    const deleted = links()[index];
    return () => {
      if (deleted?.isConnected) return null;
      const now = links();
      return now.length ? now[Math.min(index, now.length - 1)] : searchRef.current;
    };
  };

  // "/" jumps to the search box, as in most apps, unless the user is typing somewhere or a dialog is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (
        el?.closest(
          "input, textarea, select, [contenteditable=true], [role=dialog], [role=alertdialog]",
        )
      )
        return;
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const toggleSort = (id: string) =>
    change((next) => {
      const currentId = next.get("sort") ?? defaultSort.id;
      const currentDesc = next.has("dir") ? next.get("dir") === "desc" : !!defaultSort.desc;
      next.set("sort", id);
      next.set("dir", id === currentId && !currentDesc ? "desc" : "asc");
    });

  return (
    <section className="panel !p-0">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <div className="relative w-80 max-w-full">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            ref={searchRef}
            type="search"
            aria-label={text.search}
            aria-keyshortcuts="/"
            placeholder={text.search}
            className="input pl-9 pr-9 !text-[15px]"
            value={q}
            onChange={(e) => update({ q: e.target.value })}
          />
          {!q && (
            <kbd
              aria-hidden="true"
              className="num pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md bg-page px-1.5 text-xs text-ink-muted"
            >
              /
            </kbd>
          )}
        </div>
        {toolbar}
      </div>

      {rows.length === 0 && !filtered ? (
        <EmptyState icon={icon} message={text.none} action={newAction} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Search}
          message={q ? text.match : text.filter}
          action={
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if (q) update({ q: null });
                else onClearFilter?.();
                searchRef.current?.focus();
              }}
            >
              <X size={16} aria-hidden="true" />
              {q ? t("Clear search") : t("Clear filter")}
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h) => {
                    const meta = (h.column.columnDef as TableColumn<T>).meta;
                    const sorted = h.column.getIsSorted();
                    return (
                      <th
                        key={h.id}
                        scope="col"
                        aria-sort={
                          sorted === "asc"
                            ? "ascending"
                            : sorted === "desc"
                              ? "descending"
                              : undefined
                        }
                        className={`h-10 whitespace-nowrap px-4 text-[13px] font-medium text-ink-muted bg-mist-tint/60 first:pl-5 ${meta?.numeric ? "text-right" : "text-left"}`}
                        style={meta?.width ? { width: meta.width } : undefined}
                      >
                        {h.column.getCanSort() ? (
                          <button
                            type="button"
                            className={`inline-flex items-center gap-1 rounded hover:text-ink ${meta?.numeric ? "flex-row-reverse" : ""}`}
                            onClick={() => toggleSort(h.column.id)}
                          >
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            {sorted === "asc" && <ArrowUp size={14} aria-hidden="true" />}
                            {sorted === "desc" && <ArrowDown size={14} aria-hidden="true" />}
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                      </th>
                    );
                  })}
                  <th className="w-12 bg-mist-tint/60">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              ))}
            </thead>
            <tbody ref={bodyRef}>
              {visible.map((row, index) => (
                <tr
                  key={row.id}
                  className="h-12 cursor-pointer border-t border-grid/70 hover:bg-page/60 focus-within:bg-page/60"
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a, button, [role=menu]")) return;
                    navigate(hrefFor(row.original));
                  }}
                >
                  {row.getVisibleCells().map((cell, i) => {
                    const meta = (cell.column.columnDef as TableColumn<T>).meta;
                    return (
                      <td
                        key={cell.id}
                        className={`px-4 py-1.5 first:pl-5 ${meta?.numeric ? "num whitespace-nowrap text-right" : ""}`}
                      >
                        {i === 0 ? (
                          <Link
                            to={hrefFor(row.original)}
                            className={`font-medium text-ink hover:underline ${meta?.mono ? "num" : ""}`}
                          >
                            {row.original.name}
                          </Link>
                        ) : (
                          flexRender(cell.column.columnDef.cell, cell.getContext())
                        )}
                      </td>
                    );
                  })}
                  <td className="pr-3 text-right">
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger
                        className="icon-btn"
                        aria-label={t("Actions for {{name}}", { name: row.original.name })}
                      >
                        <MoreHorizontal size={18} />
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content
                          onCloseAutoFocus={() => {
                            const then = afterMenu.current;
                            afterMenu.current = null;
                            if (then) window.setTimeout(then);
                          }}
                          align="end"
                          sideOffset={4}
                          className="z-30 min-w-36 rounded-[10px] bg-raised p-1 shadow-[var(--shadow-panel),0_0_0_1px_var(--color-grid)]"
                        >
                          <DropdownMenu.Item
                            className="cursor-pointer rounded-lg px-3 py-2 text-[15px] outline-none data-[highlighted]:bg-cerulean-tint"
                            onSelect={() => {
                              afterMenu.current = () => onEdit(row.original);
                            }}
                          >
                            {t("Edit")}
                          </DropdownMenu.Item>
                          <DropdownMenu.Item
                            className="cursor-pointer rounded-lg px-3 py-2 text-[15px] text-raspberry-strong outline-none data-[highlighted]:bg-raspberry-tint"
                            onSelect={() => {
                              afterMenu.current = () =>
                                onDelete(row.original, focusAfterDeleting(index));
                            }}
                          >
                            {t("Delete")}
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
