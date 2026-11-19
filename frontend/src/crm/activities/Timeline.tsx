import { t } from "../../i18n";
import { ArrowRight, Check, FileText, Mail, MessageSquareText, Pencil, Phone, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { api, errorMessage, useRefreshAll } from "../../api";
import { ago, dateLabel } from "../../format";
import { FollowUpChip } from "../../ui/badges";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { EmptyState, LoadError, Loading } from "../../ui/states";
import { useStageMap } from "../deals/api";
import { useFollowUpDone, useTimeline, type Activity } from "./api";
import { ActivityForm } from "./ActivityForm";

export const KIND_ICON = { note: FileText, call: Phone, email: Mail, stage_change: ArrowRight };
export const KIND_TONE = {
  note: "bg-mist-tint text-ink-muted",
  call: "bg-cerulean-tint text-cerulean-strong",
  email: "bg-marigold-tint text-marigold-text",
  stage_change: "bg-coral-tint text-coral-text",
};

export function stageIcon(a: Activity) {
  if (a.kind !== "stage_change") return { Icon: KIND_ICON[a.kind], tone: KIND_TONE[a.kind] };
  if (a.to_stage === "won") return { Icon: Check, tone: "bg-sea-tint text-sea-green-text" };
  if (a.to_stage === "lost") return { Icon: X, tone: "bg-raspberry-tint text-raspberry-strong" };
  return { Icon: ArrowRight, tone: KIND_TONE.stage_change };
}

/** A checkbox to tick a follow-up done. Space toggles it. */
export function DoneBox({ activity }: { activity: Activity }) {
  const done = useFollowUpDone();
  // Ticks at once; goes back if the save fails.
  const [checked, setChecked] = useState(activity.follow_up_done);
  useEffect(() => setChecked(activity.follow_up_done), [activity.follow_up_done]);
  return (
    <input
      type="checkbox"
      className="h-5 w-5 shrink-0 accent-[#037A5B]"
      aria-label={t('Mark "{{description}}" done', { description: activity.description })}
      checked={checked}
      onChange={(e) => {
        const next = e.target.checked;
        setChecked(next);
        done.mutate(
          { id: activity.id, done: next },
          {
            onError: (err) => {
              setChecked(!next);
              toast.error(errorMessage(err));
            },
          },
        );
      }}
    />
  );
}

/** A deal's or a contact's timeline, newest first, with "Log activity". */
export function Timeline({ dealId, contactId, mainContactId }: { dealId?: number; contactId?: number; mainContactId?: number | null }) {
  const list = useTimeline({ dealId, contactId });
  const refresh = useRefreshAll();
  const [editing, setEditing] = useState<Activity | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<Activity | null>(null);
  const logButton = useRef<HTMLButtonElement>(null);
  const stages = useStageMap();
  // A stage change is stored in English; it's shown from its two stages in the chosen language.
  const stageName = (key: string) => t(stages[key]?.name ?? key);
  const describe = (a: Activity) =>
    a.kind === "stage_change" && a.from_stage && a.to_stage ? t("Moved from {{from}} to {{to}}", { from: stageName(a.from_stage), to: stageName(a.to_stage) }) : a.description;

  const logAction = (
    <button ref={logButton} type="button" className="btn btn-quiet" onClick={() => setEditing(null)}>
      <Plus size={16} aria-hidden="true" />
      {t("Log activity")}
    </button>
  );

  return (
    <section className="panel" aria-labelledby="timeline-heading">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="timeline-heading">{t("Timeline")}</h2>
        {logAction}
      </div>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <LoadError error={list.error} />
      ) : list.data.length === 0 ? (
        <EmptyState compact icon={MessageSquareText} message={t("Nothing logged yet.")} />
      ) : (
        <ol>
          {list.data.map((a) => {
            const { Icon, tone } = stageIcon(a);
            const quiet = a.kind === "stage_change";
            const other = dealId ? (
              a.contact_id ? (
                <Link className="hover:underline" to={`/contacts/${a.contact_id}`}>
                  {a.contact_name}
                </Link>
              ) : a.contact_deleted ? (
                <i>{t("Deleted contact")}</i>
              ) : null
            ) : a.deal_id ? (
              <Link className="hover:underline" to={`/deals/${a.deal_id}`}>
                {a.deal_name}
              </Link>
            ) : a.deal_deleted ? (
              <i>{t("Deleted deal")}</i>
            ) : null;
            return (
              <li key={a.id} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-start gap-3 border-t border-grid/70 py-3 first:border-0">
                <span className={`grid h-8 w-8 place-items-center rounded-[10px] ${tone}`} aria-hidden="true">
                  <Icon size={16} />
                </span>
                <div className="min-w-0">
                  <p className={quiet ? "text-ink-muted" : "font-medium"}>{describe(a)}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-muted">
                    <time dateTime={a.happened_at} title={`${dateLabel(a.happened_at)} ${a.happened_at.slice(11, 16)}`}>
                      {ago(a.happened_at)}
                    </time>
                    {other && <span aria-hidden="true">·</span>}
                    {other}
                  </p>
                  {a.follow_up_date && (
                    <div className="mt-2 flex items-center gap-2">
                      <DoneBox activity={a} />
                      <FollowUpChip date={a.follow_up_date} done={a.follow_up_done} />
                    </div>
                  )}
                </div>
                {!quiet && (
                  <div className="flex gap-1">
                    <button type="button" className="icon-btn" aria-label={t('Edit "{{description}}"', { description: a.description })} onClick={() => setEditing(a)}>
                      <Pencil size={15} />
                    </button>
                    <button type="button" className="icon-btn" aria-label={t('Delete "{{description}}"', { description: a.description })} onClick={() => setDeleting(a)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <ActivityForm
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        activity={editing ?? undefined}
        dealId={dealId}
        contactId={contactId ?? mainContactId ?? undefined}
      />
      {deleting && (
        <ConfirmDelete
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          title={t("Delete this activity?")}
          description={t('"{{description}}" will be removed from every timeline. This can\'t be undone.', { description: deleting.description })}
          deletedMessage={t("Activity deleted")}
          onConfirm={async () => {
            await api.del(`/activities/${deleting.id}`);
            await refresh();
            window.setTimeout(() => logButton.current?.focus(), 50);
          }}
        />
      )}
    </section>
  );
}
