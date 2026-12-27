import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, useRefreshAll } from "../../api";
import { price } from "../../format";
import { t } from "../../i18n";
import { AddedBy } from "../../ui/AddedBy";
import { Detail, Muted, PageHeader } from "../../ui/AppLayout";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { isNotFound, LoadError, Loading, RecordNotFound } from "../../ui/states";
import { useProduct } from "./api";
import { ArchivedChip, ProductForm } from "./ProductForm";

export function ProductPage() {
  const id = Number(useParams().id);
  const product = useProduct(id);
  const navigate = useNavigate();
  const refresh = useRefreshAll();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (product.isPending) return <Loading />;
  // A reload that fails for a moment keeps the page and an open form; a deleted one doesn't.
  if (product.data === undefined || isNotFound(product.error))
    return (
      <LoadError
        error={product.error}
        notFound={
          <RecordNotFound what="product" backTo="/products" backLabel={t("Back to products")} />
        }
      />
    );
  const p = product.data;

  return (
    <>
      <PageHeader
        title={p.name}
        sub={
          <>
            <Link to="/products" className="link">
              {t("Products")}
            </Link>
            <AddedBy name={p.created_by_name} at={p.created_at} />
            {p.archived && (
              <div className="mt-1.5">
                <ArchivedChip />
              </div>
            )}
          </>
        }
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden="true" />
              {t("Edit")}
            </button>
            <button
              type="button"
              className="btn btn-secondary !text-raspberry-strong"
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={16} aria-hidden="true" />
              {t("Delete")}
            </button>
          </>
        }
      />

      <section className="panel" aria-label={t("Details")}>
        <dl className="grid grid-cols-3 gap-x-6 gap-y-4">
          <Detail label={t("Unit price")}>
            <span className="num">{price(p.unit_price_cents)}</span>
          </Detail>
          <Detail label={t("Status")}>{p.archived ? t("Archived") : t("Active")}</Detail>
          <div className="col-span-3">
            <Detail label={t("Description")}>
              {p.description ? (
                <p className="whitespace-pre-line">{p.description}</p>
              ) : (
                <Muted>{t("No description")}</Muted>
              )}
            </Detail>
          </div>
        </dl>
      </section>

      <ProductForm open={editing} onClose={() => setEditing(false)} product={p} />
      {deleting && (
        <ConfirmDelete
          open
          onOpenChange={(open) => !open && setDeleting(false)}
          title={t("Delete {{name}}?", { name: p.name })}
          description={t("This can't be undone.")}
          deletedMessage={t("Product deleted")}
          focusAfterDelete="new page"
          onConfirm={async () => {
            await api.del(`/products/${id}`);
            qc.removeQueries({ queryKey: ["products", id] });
            navigate("/products");
            await refresh();
          }}
        />
      )}
    </>
  );
}
