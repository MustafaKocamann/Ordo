import { t } from "../../i18n";
import { Pencil, Repeat2, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { api, errorMessage, useLeaveDeleted, useRefreshAll } from "../../api";
import { dateLabel, money, percent } from "../../format";
import { AddedBy } from "../../ui/AddedBy";
import { Detail, Muted, PageHeader } from "../../ui/AppLayout";
import { LateBadge, NextStep, QuietBadge, StageBadge } from "../../ui/badges";
import { useContacts } from "../contacts/api";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { isNotFound, LoadError, Loading, RecordNotFound } from "../../ui/states";
import { Timeline } from "../activities/Timeline";
import {
  dealDeleteText,
  moveDeal,
  quietDays,
  useDeal,
  useStageName,
  useStages,
  type Deal,
  type DealImpact,
} from "./api";
import { DealForm } from "./DealForm";

export function DealPage() {
  const id = Number(useParams().id);
  const deal = useDeal(id);
  const stages = useStages();
  const stageName = useStageName();
  const navigate = useNavigate();
  const refresh = useRefreshAll();
  const deleted = useLeaveDeleted();
  const stageId = useId();
  const [editing, setEditing] = useState(false);
  const [impact, setImpact] = useState<DealImpact | null>(null);
  const [moving, setMoving] = useState(false);
  const [repeating, setRepeating] = useState(false);

  if (deal.isPending || deleted.leaving) return <Loading />;
  // A reload that fails for a moment keeps the page and an open form; a deleted deal doesn't.
  if (deal.data === undefined || isNotFound(deal.error))
    return (
      <LoadError
        error={deal.error}
        notFound={<RecordNotFound what="deal" backTo="/deals" backLabel={t("Back to deals")} />}
      />
    );
  const d = deal.data;
  const text = impact && dealDeleteText(d.name, impact);
  const isOpen = stages.find((s) => s.key === d.stage)?.open ?? false;

  const changeStage = async (key: string) => {
    if (key === d.stage || moving) return;
    setMoving(true);
    try {
      // Same rules as dragging: the deal goes to the top of the new column.
      await moveDeal(d.id, key, 0);
      toast.success(t("Moved to {{stage}}", { stage: stageName(key) }));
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
        sub={
          <>
            <Link to="/deals" className="link">
              {t("Deals")}
            </Link>
            <AddedBy name={d.created_by_name} at={d.created_at} />
          </>
        }
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRepeating(true)}>
              <Repeat2 size={16} aria-hidden="true" />
              {t("Repeat order")}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden="true" />
              {t("Edit")}
            </button>
            <button
              type="button"
              className="btn btn-secondary !text-raspberry-strong"
              onClick={() =>
                api
                  .get<DealImpact>(`/deals/${id}/delete-impact`)
                  .then(setImpact, (e) => toast.error(errorMessage(e)))
              }
            >
              <Trash2 size={16} aria-hidden="true" />
              {t("Delete")}
            </button>
          </>
        }
      />

      <section className="panel mb-4" aria-label={t("Details")}>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <StageBadge stage={d.stage} />
          {d.is_late && <LateBadge closeDate={d.close_date} />}
          <label htmlFor={stageId} className="ml-auto text-sm font-medium text-ink-muted">
            {t("Move to stage")}
          </label>
          <select
            id={stageId}
            className="input !w-48"
            value={d.stage}
            // Not disabled while a move saves, which would drop its focus to the page: changeStage
            // ignores a change then, and the select keeps showing the deal's stage.
            aria-disabled={moving || undefined}
            onChange={(e) => changeStage(e.target.value)}
          >
            {stages.map((s) => (
              <option key={s.key} value={s.key}>
                {t(s.name)}
              </option>
            ))}
          </select>
        </div>
        <DealFacts deal={d} isOpen={isOpen} />
      </section>

      <Timeline dealId={d.id} mainContactId={d.contact_id} />

      <DealForm open={editing} onClose={() => setEditing(false)} deal={d} />
      <DealForm
        open={repeating}
        onClose={() => setRepeating(false)}
        copyOf={d}
        onSaved={(saved) => navigate(`/deals/${saved.id}`)}
      />
      {impact && text && (
        <ConfirmDelete
          open
          onOpenChange={(open) => !open && setImpact(null)}
          title={text.title}
          description={text.body}
          deletedMessage={t("Deal deleted")}
          focusAfterDelete="new page"
          onConfirm={async () => {
            await api.del(`/deals/${id}`);
            await deleted.leave(
              () => navigate("/deals"),
              [
                ["deals", id],
                ["activities", { dealId: id }],
              ],
            );
          }}
        />
      )}
    </>
  );
}

/** The deal's figures, organization, main contact and, while open, its next step. */
function DealFacts({ deal: d, isOpen }: { deal: Deal; isOpen: boolean }) {
  const contacts = useContacts();
  const quiet = isOpen ? quietDays(d.last_activity_on) : null;
  const mainContact = (contacts.data ?? []).find((c) => c.id === d.contact_id);
  return (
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
        <span className={`num text-xl font-semibold ${d.is_late ? "text-raspberry-strong" : ""}`}>
          {dateLabel(d.close_date)}
        </span>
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
          <>
            <Link className="link" to={`/contacts/${d.contact_id}`}>
              {d.contact_name}
            </Link>
            {mainContact?.email && (
              <a className="link block w-fit text-sm" href={`mailto:${mainContact.email}`}>
                {mainContact.email}
              </a>
            )}
            {mainContact?.phone && (
              <a className="link num block w-fit text-sm" href={`tel:${mainContact.phone}`}>
                {mainContact.phone}
              </a>
            )}
          </>
        ) : (
          <Muted>{t("No main contact")}</Muted>
        )}
      </Detail>
      {isOpen && (
        <Detail label={t("Next step")}>
          <span
            className="flex flex-wrap items-center gap-1.5 text-sm"
            data-testid="deal-next-step"
          >
            <NextStep date={d.next_follow_up} />
            {quiet !== null && <QuietBadge days={quiet} />}
          </span>
        </Detail>
      )}
    </dl>
  );
}
