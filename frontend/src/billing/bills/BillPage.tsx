import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { AccountingPanel } from "../../accounting/AccountingPanel";
import { api, errorMessage, useLeaveDeleted, useRefreshAll } from "../../api";
import { dateLabel, price } from "../../format";
import { t } from "../../i18n";
import { AddedBy } from "../../ui/AddedBy";
import { Detail, Muted, PageHeader } from "../../ui/AppLayout";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { isNotFound, LoadError, Loading, RecordNotFound } from "../../ui/states";
import { StatusBadge } from "../StatusBadge";
import { categoryLabel, useBill, type Bill } from "./api";
import { BillForm } from "./BillForm";

export function BillPage() {
  const id = Number(useParams().id);
  const bill = useBill(id);
  const navigate = useNavigate();
  const refresh = useRefreshAll();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const deleted = useLeaveDeleted();

  if (bill.isPending || deleted.leaving) return <Loading />;
  if (bill.data === undefined || isNotFound(bill.error))
    return (
      <LoadError
        error={bill.error}
        notFound={<RecordNotFound what="bill" backTo="/bills" backLabel={t("Back to bills")} />}
      />
    );
  const b = bill.data;
  const paid = b.status === "paid";

  const togglePaid = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await api.post<Bill>(`/bills/${id}/${paid ? "unpay" : "pay"}`);
      qc.setQueryData(["bills", id], saved);
      toast.success(paid ? t("Bill marked as unpaid") : t("Bill marked as paid"));
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            {b.number}
            <StatusBadge status={b.status} />
          </span>
        }
        sub={
          <>
            <Link to="/bills" className="link">
              {t("Bills")}
            </Link>
            <AddedBy name={b.created_by_name ?? null} at={b.created_at} />
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary !text-raspberry-strong"
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={16} aria-hidden="true" />
              {t("Delete")}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden="true" />
              {t("Edit")}
            </button>
            <button
              type="button"
              className={`btn ${paid ? "btn-secondary" : "btn-primary"}`}
              aria-disabled={busy || undefined}
              onClick={togglePaid}
            >
              {paid ? t("Mark as unpaid") : t("Mark as paid")}
            </button>
          </>
        }
      />

      <section className="panel" aria-label={t("Details")}>
        <dl className="grid grid-cols-3 gap-x-6 gap-y-4">
          <Detail label={t("Supplier")}>{b.supplier}</Detail>
          <Detail label={t("Category")}>{categoryLabel(b.category)}</Detail>
          <Detail label={t("Amount")}>
            <span className="num">{price(b.amount_cents)}</span>
          </Detail>
          <Detail label={t("Bill date")}>{dateLabel(b.bill_date)}</Detail>
          <Detail label={t("Due date")}>{dateLabel(b.due_date)}</Detail>
          <Detail label={t("Paid on")}>
            {b.paid_on ? dateLabel(b.paid_on) : <Muted>{t("Not paid yet")}</Muted>}
          </Detail>
          <div className="col-span-3">
            <Detail label={t("Notes")}>
              {b.notes ? (
                <p className="whitespace-pre-line">{b.notes}</p>
              ) : (
                <Muted>{t("No notes")}</Muted>
              )}
            </Detail>
          </div>
        </dl>
      </section>
      <AccountingPanel kind="bill" id={id} />

      <BillForm open={editing} onClose={() => setEditing(false)} bill={b} />
      {deleting && (
        <ConfirmDelete
          open
          onOpenChange={(open) => !open && setDeleting(false)}
          title={t("Delete bill {{number}}?", { number: b.number })}
          description={t("This can't be undone.")}
          deletedMessage={t("Bill deleted")}
          focusAfterDelete="new page"
          onConfirm={async () => {
            await api.del(`/bills/${id}`);
            await deleted.leave(
              () => navigate("/bills"),
              [
                ["bills", id],
                ["accounting", "source", "bill", id],
              ],
            );
          }}
        />
      )}
    </>
  );
}
