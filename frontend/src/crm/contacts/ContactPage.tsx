import { t } from "../../i18n";
import { BriefcaseBusiness, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { api, errorMessage, useLeaveDeleted } from "../../api";
import { dateLabel, money } from "../../format";
import { AddedBy } from "../../ui/AddedBy";
import { Detail, Muted, PageHeader } from "../../ui/AppLayout";
import { LateBadge, StageBadge, StatusBadge } from "../../ui/badges";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { EmptyState, isNotFound, LoadError, Loading, RecordNotFound } from "../../ui/states";
import { Timeline } from "../activities/Timeline";
import { contactDeleteText, useContact, type ContactImpact } from "./api";
import { ContactForm } from "./ContactForm";

export function ContactPage() {
  const id = Number(useParams().id);
  const contact = useContact(id);
  const navigate = useNavigate();
  const deleted = useLeaveDeleted();
  const [editing, setEditing] = useState(false);
  const [impact, setImpact] = useState<ContactImpact | null>(null);

  if (contact.isPending || deleted.leaving) return <Loading />;
  // A reload that fails for a moment keeps the page and an open form; a deleted contact doesn't.
  if (contact.data === undefined || isNotFound(contact.error))
    return (
      <LoadError
        error={contact.error}
        notFound={
          <RecordNotFound what="contact" backTo="/contacts" backLabel={t("Back to contacts")} />
        }
      />
    );
  const c = contact.data;
  const text = impact && contactDeleteText(c.name, impact);

  return (
    <>
      <PageHeader
        title={c.name}
        sub={
          <>
            <Link to="/contacts" className="link">
              {t("Contacts")}
            </Link>
            <AddedBy name={c.created_by_name} at={c.created_at} />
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
              onClick={() =>
                api
                  .get<ContactImpact>(`/contacts/${id}/delete-impact`)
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
        <dl className="grid grid-cols-3 gap-x-6 gap-y-4">
          <Detail label={t("Organization")}>
            {c.organization_id ? (
              <Link className="link" to={`/organizations/${c.organization_id}`}>
                {c.organization_name}
              </Link>
            ) : (
              <Muted>{t("No organization")}</Muted>
            )}
          </Detail>
          <Detail label={t("Job title")}>
            {c.job_title ?? <Muted>{t("No job title")}</Muted>}
          </Detail>
          <Detail label={t("Status")}>
            <StatusBadge status={c.status} />
          </Detail>
          <Detail label={t("Email")}>
            {c.email ? (
              <a className="link" href={`mailto:${c.email}`}>
                {c.email}
              </a>
            ) : (
              <Muted>{t("No email")}</Muted>
            )}
          </Detail>
          <Detail label={t("Phone")}>
            {c.phone ? (
              <a className="link num" href={`tel:${c.phone}`}>
                {c.phone}
              </a>
            ) : (
              <Muted>{t("No phone")}</Muted>
            )}
          </Detail>
        </dl>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-start gap-4">
        <section className="panel" aria-labelledby="contact-deals">
          <h2 id="contact-deals" className="mb-2">
            {t("Deals as main contact")}
          </h2>
          {c.deals.length === 0 ? (
            <EmptyState
              compact
              icon={BriefcaseBusiness}
              message={t("Not the main contact on any deal yet.")}
            />
          ) : (
            <ul>
              {c.deals.map((d) => (
                <li key={d.id} className="border-t border-grid/70 py-2.5 first:border-0">
                  <div className="flex items-center justify-between gap-3">
                    <Link to={`/deals/${d.id}`} className="font-medium hover:underline">
                      {d.name}
                    </Link>
                    <span className="num">{money(d.value_cents)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                    <StageBadge stage={d.stage} />
                    <span className="num">{dateLabel(d.close_date)}</span>
                    {d.is_late && <LateBadge closeDate={d.close_date} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Timeline contactId={c.id} />
      </div>

      <ContactForm open={editing} onClose={() => setEditing(false)} contact={c} />
      {impact && text && (
        <ConfirmDelete
          open
          onOpenChange={(open) => !open && setImpact(null)}
          title={text.title}
          description={text.body}
          deletedMessage={t("Contact deleted")}
          focusAfterDelete="new page"
          onConfirm={async () => {
            await api.del(`/contacts/${id}`);
            await deleted.leave(
              () => navigate("/contacts"),
              [
                ["contacts", id],
                ["activities", { contactId: id }],
              ],
            );
          }}
        />
      )}
    </>
  );
}
