import { useQueryClient } from "@tanstack/react-query";
import type { CellContext } from "@tanstack/react-table";
import { Plus, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { api, errorMessage, useRefreshAll } from "../../api";
import { dateLabel, price } from "../../format";
import { t } from "../../i18n";
import { PageHeader } from "../../ui/AppLayout";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { DataTable, type TableColumn } from "../../ui/DataTable";
import { Segmented } from "../../ui/fields";
import { LoadError, Loading } from "../../ui/states";
import { statusLabel, StatusBadge } from "../StatusBadge";
import { categoryLabel, readShow, shows, useBills, type Bill, type Show } from "./api";
import { BillForm } from "./BillForm";

type Row = Bill & { name: string };

const SHOW_LABEL: Record<Show, string> = {
  all: "All",
  unpaid: "Unpaid",
  overdue: "Overdue",
  paid: "Paid",
};

const day = (c: CellContext<Row, unknown>) => (
  <span className="num whitespace-nowrap">{dateLabel(c.getValue<string>())}</span>
);

const COLUMNS: TableColumn<Row>[] = [
  {
    id: "number",
    accessorKey: "name",
    header: () => t("Bill number"),
    sortingFn: "text",
    meta: { mono: true },
  },
  { id: "supplier", accessorKey: "supplier", header: () => t("Supplier") },
  {
    id: "category",
    accessorFn: (r) => categoryLabel(r.category),
    header: () => t("Category"),
  },
  {
    id: "bill_date",
    accessorKey: "bill_date",
    header: () => t("Bill date"),
    enableGlobalFilter: false,
    cell: day,
  },
  {
    id: "due_date",
    accessorKey: "due_date",
    header: () => t("Due date"),
    enableGlobalFilter: false,
    cell: day,
  },
  {
    id: "amount",
    accessorKey: "amount_cents",
    header: () => t("Amount"),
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

export function BillsPage() {
  const list = useBills();
  const qc = useQueryClient();
  const refresh = useRefreshAll();
  const [params, setParams] = useSearchParams();
  const show = readShow(params.get("show"));
  const [editing, setEditing] = useState<Bill | null | undefined>(undefined); // undefined = closed, null = new
  const [deleting, setDeleting] = useState<{ row: Row; done: () => void } | null>(null);

  const setShow = (s: Show) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (s === "all") next.delete("show");
        else next.set("show", s);
        return next;
      },
      { replace: true },
    );

  const all = useMemo(() => (list.data ?? []).map((b) => ({ ...b, name: b.number })), [list.data]);
  const rows = useMemo(() => all.filter((b) => shows(b, show)), [all, show]);

  const newButton = (
    <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
      <Plus size={18} aria-hidden="true" />
      {t("New bill")}
    </button>
  );

  return (
    <>
      <PageHeader title={t("Bills")} actions={newButton} />
      {list.isPending ? (
        <Loading />
      ) : list.data === undefined ? (
        <LoadError error={list.error} />
      ) : (
        <DataTable
          rows={rows}
          columns={COLUMNS}
          noun="bills"
          icon={Wallet}
          hrefFor={(r) => `/bills/${r.id}`}
          defaultSort={{ id: "due_date" }}
          newAction={newButton}
          filtered={show !== "all" && all.length > 0}
          onClearFilter={() => setShow("all")}
          toolbar={
            <Segmented<Show>
              label={t("Show")}
              onPanel
              options={(["all", "unpaid", "overdue", "paid"] as const).map((s) => ({
                value: s,
                label: (
                  <>
                    {t(SHOW_LABEL[s])}{" "}
                    <span className="num opacity-80">{all.filter((b) => shows(b, s)).length}</span>
                  </>
                ),
              }))}
              value={show}
              onChange={setShow}
            />
          }
          onEdit={(row) =>
            qc
              .fetchQuery({
                queryKey: ["bills", row.id],
                queryFn: () => api.get<Bill>(`/bills/${row.id}`),
              })
              .then(setEditing, (e) => toast.error(errorMessage(e)))
          }
          onDelete={(row, done) => setDeleting({ row, done })}
        />
      )}
      <BillForm
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        bill={editing ?? undefined}
      />
      {deleting && (
        <ConfirmDelete
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          title={t("Delete bill {{number}}?", { number: deleting.row.number })}
          description={t("This can't be undone.")}
          deletedMessage={t("Bill deleted")}
          onConfirm={async () => {
            await api.del(`/bills/${deleting.row.id}`);
            deleting.done();
            await refresh();
          }}
        />
      )}
    </>
  );
}
