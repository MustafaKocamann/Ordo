import { t } from "../../i18n";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { api, errorMessage, useRefreshAll } from "../../api";
import { dateLabel, money, percent } from "../../format";
import { Detail, Muted, PageHeader } from "../../ui/AppLayout";
import { LateBadge, StageBadge } from "../../ui/badges";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { LoadError, Loading, RecordNotFound } from "../../ui/states";
import { Timeline } from "../activities/Timeline";
import { dealDeleteText, moveDeal, useDeal, useStages, type DealImpact } from "./api";
import { DealForm } from "./DealForm";

export function DealPage() {
  const id = Number(useParams().id);
  const deal = useDeal(id);
  const stages = useStages();
  const navigate = useNavigate();
  const refresh = useRefreshAll();
  const qc = useQueryClient();
  const stageId = useId();
  const [editing, setEditing] = useState(false);
  const [impact, setImpact] = useState<DealImpact | null>(null);
  const [moving, setMoving] = useState(false);

  if (deal.isPending) return <Loading />;
  if (deal.isError) return <LoadError error={deal.error} notFound={<RecordNotFound what="deal" backTo="/deals" backLabel={t("Back to deals")} />} />;
  const d = deal.data;
  const stage = stages.find((s) => s.key === d.stage);
  const text = impact && dealDeleteText(d.name, impact);

  const changeStage = async (key: string) => {
    if (key === d.stage || moving) return;
    setMoving(true);
    try {
      // Same rules as dragging: the deal goes to the top of the new column.
      await moveDeal(d.id, key, 0);
      toast.success(t("Moved to {{stage}}", { stage: t(stages.find((s) => s.key === key)?.name ?? key) }));
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMoving(false);
    }
  };

  return (
    <>
      <PageHeader
        title={d.name}
        sub={<Link to="/deals" className="link">{t("Deals")}</Link>}
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden="true" />
              {t("Edit")}
            </button>
            <button
              type="button"
              className="btn btn-secondary !text-raspberry-strong"
              onClick={() => api.get<DealImpact>(`/deals/${id}/delete-impact`).then(setImpact, (e) => toast.error(errorMessage(e)))}
            >
              <Trash2 size={16} aria-hidden="true" />
              {t("Delete")}
            </button>
          </>
        }
      />

      <section className="panel mb-4" aria-label={t("Details")}>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <StageBadge stage={d.stage} name={stage?.name ?? d.stage} />
          {d.is_late && <LateBadge closeDate={d.close_date} />}
          <label htmlFor={stageId} className="ml-auto text-sm font-medium text-ink-muted">
            {t("Move to stage")}
          </label>
          <select id={stageId} className="input !w-48" value={d.stage} disabled={moving} onChange={(e) => changeStage(e.target.value)}>
            {stages.map((s) => (
              <option key={s.key} value={s.key}>
                {t(s.name)}
              </option>
            ))}
          </select>
        </div>
        <dl className="grid grid-cols-4 gap-x-6 gap-y-4">
          <Detail label={t("Value")}>
            <span className="num text-xl font-semibold">{money(d.value_cents)}</span>
          </Detail>
          <Detail label={t("Probability")}>
            <span className="num text-xl font-semibold">{percent(d.probability)}</span>
          </Detail>
          <Detail label={t("Expected value")}>
            <span className="num text-xl font-semibold" data-testid="deal-expected">
              {money(d.expected_cents)}
            </span>
          </Detail>
          <Detail label={t("Close date")}>
            <span className={`num text-xl font-semibold ${d.is_late ? "text-raspberry-strong" : ""}`}>{dateLabel(d.close_date)}</span>
          </Detail>
          <Detail label={t("Organization")}>
            {d.organization_id ? (
              <Link className="link" to={`/organizations/${d.organization_id}`}>
                {d.organization_name}
              </Link>
            ) : (
              <Muted>{t("No organization")}</Muted>
            )}
          </Detail>
          <Detail label={t("Main contact")}>
            {d.contact_id ? (
              <Link className="link" to={`/contacts/${d.contact_id}`}>
                {d.contact_name}
              </Link>
            ) : (
              <Muted>{t("No main contact")}</Muted>
            )}
          </Detail>
        </dl>
      </section>

      <Timeline dealId={d.id} mainContactId={d.contact_id} />

      <DealForm open={editing} onClose={() => setEditing(false)} deal={d} />
      {impact && text && (
        <ConfirmDelete
          open
          onOpenChange={(open) => !open && setImpact(null)}
          title={text.title}
          description={text.body}
          deletedMessage={t("Deal deleted")}
          onConfirm={async () => {
            await api.del(`/deals/${id}`);
            qc.removeQueries({ queryKey: ["deals", id] });
            navigate("/deals");
            await refresh();
          }}
        />
      )}
    </>
  );
}
