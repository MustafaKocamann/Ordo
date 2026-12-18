import { FileText, Plus, type LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, useRefreshAll } from "../../api";
import { dateLabel, price } from "../../format";
import { t } from "../../i18n";
import { PageHeader } from "../../ui/AppLayout";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { DataTable, type TableColumn } from "../../ui/DataTable";
import { Segmented } from "../../ui/fields";
import { LoadError, Loading } from "../../ui/states";
import { statusLabel, StatusBadge } from "../StatusBadge";
import { numberLabel, type SalesDocument } from "./api";
import { useDocuments, type DocumentKind, type Filter } from "./kind";

type Row = SalesDocument & { name: string };

/** The filter in the address (?show=), All when it names none of the kind's filters. */
export function readFilter(filters: Filter[], value: string | null): Filter {
  return filters.find((f) => f.value === value) ?? filters[0];
}

export const inFilter = (filter: Filter, status: string) =>
  filter.statuses === null || filter.statuses.includes(status);

function columns(kind: DocumentKind): TableColumn<Row>[] {
  const words = kind.words();
  return [
    {
      id: "number",
      accessorKey: "name",
      header: () => t("Number"),
      sortingFn: "text",
      meta: { mono: true },
    },
    {
      id: "organization",
      accessorFn: (r) => r.organization_name ?? "",
      header: () => t("Organization"),
      cell: (c) => c.getValue<string>() || <span className="text-ink-muted">–</span>,
    },
    {
      id: "issue_date",
      accessorKey: "issue_date",
      header: () => t("Date"),
      enableGlobalFilter: false,
      cell: (c) => <span className="num whitespace-nowrap">{dateLabel(c.getValue<string>())}</span>,
    },
    {
      id: "closing_date",
      accessorKey: "closing_date",
      header: () => words.closingLabel,
      enableGlobalFilter: false,
      cell: (c) => <span className="num whitespace-nowrap">{dateLabel(c.getValue<string>())}</span>,
    },
    {
      id: "total",
      accessorKey: "total_cents",
      header: () => t("Total"),
      enableGlobalFilter: false,
      meta: { numeric: true },
      cell: (c) => price(c.getValue<number>()),
    },
    {
      id: "status",
      accessorFn: (r) => statusLabel(r.status),
      header: () => t("Status"),
      cell: (c) => <StatusBadge status={c.row.original.status} />,
    },
  ];
}

/** The quotes or invoices table, with its status filter. */
export function DocumentsPage({
  kind,
  icon = FileText,
}: {
  kind: DocumentKind;
  icon?: LucideIcon;
}) {
  const words = kind.words();
  const list = useDocuments(kind);
  const navigate = useNavigate();
  const refresh = useRefreshAll();
  const [params, setParams] = useSearchParams();
  const filters = kind.filters();
  const filter = readFilter(filters, params.get("show"));
  const [deleting, setDeleting] = useState<{ row: Row; done: () => void } | null>(null);

  const setFilter = (value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === filters[0].value) next.delete("show");
        else next.set("show", value);
        return next;
      },
      { replace: true },
    );

  const all = useMemo(
    () => (list.data ?? []).map((d) => ({ ...d, name: numberLabel(kind.prefix, d.number) })),
    [list.data, kind.prefix],
  );
  // The React Compiler memoizes these; the list is small enough to filter on every render anyway.
  const rows = all.filter((d) => inFilter(filter, d.status));
  const tableColumns = columns(kind);

  const newButton = (
    <Link to={`/${kind.plural}/new`} className="btn btn-primary">
      <Plus size={18} aria-hidden="true" />
      {words.newButton}
    </Link>
  );

  return (
    <>
      <PageHeader title={words.list} actions={newButton} />
      {list.isPending ? (
        <Loading />
      ) : list.data === undefined ? (
        <LoadError error={list.error} />
      ) : (
        <DataTable
          rows={rows}
          columns={tableColumns}
          noun={kind.plural as "quotes" | "invoices"}
          icon={icon}
          hrefFor={(r) => `/${kind.plural}/${r.id}`}
          defaultSort={{ id: "number", desc: true }}
          newAction={newButton}
          filtered={filter.statuses !== null && all.length > 0}
          onClearFilter={() => setFilter(filters[0].value)}
          toolbar={
            <Segmented<string>
              label={t("Show")}
              onPanel
              options={filters.map((f) => ({
                value: f.value,
                label: (
                  <>
                    {f.label}{" "}
                    <span className="num opacity-80">
                      {all.filter((d) => inFilter(f, d.status)).length}
                    </span>
                  </>
                ),
              }))}
              value={filter.value}
              onChange={setFilter}
            />
          }
          onEdit={(row) => navigate(`/${kind.plural}/${row.id}`)}
          onDelete={(row, done) => setDeleting({ row, done })}
        />
      )}
      {deleting && (
        <ConfirmDelete
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          title={t("Delete {{name}}?", { name: deleting.row.name })}
          description={t("This can't be undone.")}
          deletedMessage={words.deleted}
          onConfirm={async () => {
            await api.del(`/${kind.plural}/${deleting.row.id}`);
            deleting.done();
            await refresh();
          }}
        />
      )}
    </>
  );
}
