import { useQueryClient } from "@tanstack/react-query";
import { Package, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { api, errorMessage, useRefreshAll } from "../../api";
import { price } from "../../format";
import { t } from "../../i18n";
import { PageHeader } from "../../ui/AppLayout";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { DataTable, type TableColumn } from "../../ui/DataTable";
import { Segmented } from "../../ui/fields";
import { LoadError, Loading } from "../../ui/states";
import { readShow, shows, useProducts, type Product, type ProductRow, type Show } from "./api";
import { ArchivedChip, ProductForm } from "./ProductForm";

const SHOW_LABEL: Record<Show, string> = {
  active: "Active",
  archived: "Archived",
  all: "All",
};

function columns(show: Show): TableColumn<ProductRow>[] {
  return [
    { id: "name", accessorKey: "name", header: () => t("Name"), sortingFn: "text" },
    {
      id: "description",
      accessorFn: (r) => r.description ?? "",
      header: () => t("Description"),
      cell: (c) => (
        <span className="flex items-center gap-2">
          {show === "all" && c.row.original.archived && <ArchivedChip />}
          <span className="line-clamp-1 text-ink-muted">{c.getValue<string>() || "–"}</span>
        </span>
      ),
    },
    {
      id: "unit_price",
      accessorKey: "unit_price_cents",
      header: () => t("Unit price"),
      enableGlobalFilter: false,
      meta: { numeric: true },
      cell: (c) => price(c.getValue<number>()),
    },
  ];
}

export function ProductsPage() {
  const list = useProducts();
  const qc = useQueryClient();
  const refresh = useRefreshAll();
  const [params, setParams] = useSearchParams();
  const show = readShow(params.get("show"));
  const [editing, setEditing] = useState<Product | null | undefined>(undefined); // undefined = closed, null = new
  const [deleting, setDeleting] = useState<{ row: ProductRow; done: () => void } | null>(null);

  const setShow = (s: Show) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (s === "active") next.delete("show");
        else next.set("show", s);
        return next;
      },
      { replace: true },
    );

  const rows = useMemo(() => (list.data ?? []).filter((p) => shows(p, show)), [list.data, show]);
  const tableColumns = useMemo(() => columns(show), [show]);
  const count = (s: Show) => (list.data ?? []).filter((p) => shows(p, s)).length;

  const newButton = (
    <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
      <Plus size={18} aria-hidden="true" />
      {t("New product")}
    </button>
  );

  return (
    <>
      <PageHeader title={t("Products")} actions={newButton} />
      {list.isPending ? (
        <Loading />
      ) : list.data === undefined ? (
        <LoadError error={list.error} />
      ) : (
        <DataTable
          rows={rows}
          columns={tableColumns}
          noun="products"
          icon={Package}
          hrefFor={(r) => `/products/${r.id}`}
          defaultSort={{ id: "name" }}
          newAction={newButton}
          filtered={show !== "all" && list.data.length > 0}
          onClearFilter={() => setShow("all")}
          toolbar={
            <Segmented<Show>
              label={t("Show")}
              onPanel
              options={(["active", "archived", "all"] as const).map((s) => ({
                value: s,
                label: (
                  <>
                    {t(SHOW_LABEL[s])} <span className="num opacity-80">{count(s)}</span>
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
                queryKey: ["products", row.id],
                queryFn: () => api.get<Product>(`/products/${row.id}`),
              })
              .then(setEditing, (e) => toast.error(errorMessage(e)))
          }
          onDelete={(row, done) => setDeleting({ row, done })}
        />
      )}
      <ProductForm
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        product={editing ?? undefined}
      />
      {deleting && (
        <ConfirmDelete
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          title={t("Delete {{name}}?", { name: deleting.row.name })}
          description={t("This can't be undone.")}
          deletedMessage={t("Product deleted")}
          onConfirm={async () => {
            await api.del(`/products/${deleting.row.id}`);
            deleting.done();
            await refresh();
          }}
        />
      )}
    </>
  );
}
