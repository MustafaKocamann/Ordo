import { t } from "../../i18n";
import { useQueryClient } from "@tanstack/react-query";
import { BriefcaseBusiness, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { api, errorMessage, useRefreshAll } from "../../api";
import { dateLabel, money } from "../../format";
import { AddedBy } from "../../ui/AddedBy";
import { Detail, Muted, PageHeader } from "../../ui/AppLayout";
import { LateBadge, StageBadge, StatusBadge } from "../../ui/badges";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { EmptyState, isNotFound, LoadError, Loading, RecordNotFound } from "../../ui/states";
import { ContactForm } from "../contacts/ContactForm";
import { useStageMap } from "../deals/api";
import { organizationDeleteText, useOrganization, type OrganizationImpact } from "./api";
import { OrganizationForm } from "./OrganizationForm";

export function OrganizationPage() {
  const id = Number(useParams().id);
  const org = useOrganization(id);
  const stages = useStageMap();
  const navigate = useNavigate();
  const refresh = useRefreshAll();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [addingContact, setAddingContact] = useState(false);
  const [impact, setImpact] = useState<OrganizationImpact | null>(null);

  if (org.isPending) return <Loading />;
  // A reload that fails for a moment keeps the page and an open form; a deleted one doesn't.
  if (org.data === undefined || isNotFound(org.error))
    return (
      <LoadError
        error={org.error}
        notFound={
          <RecordNotFound
            what="organization"
            backTo="/organizations"
            backLabel={t("Back to organizations")}
          />
        }
      />
    );
  const o = org.data;
  const text = impact && organizationDeleteText(o.name, impact);

  return (
    <>
      <PageHeader
        title={o.name}
        sub={
          <>
            <Link to="/organizations" className="link">
              {t("Organizations")}
            </Link>
            <AddedBy name={o.created_by_name} at={o.created_at} />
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
                  .get<OrganizationImpact>(`/organizations/${id}/delete-impact`)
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
          <Detail label={t("Industry")}>{o.industry ?? <Muted>{t("No industry")}</Muted>}</Detail>
          <Detail label={t("Website")}>
            {o.website ? (
              <a className="link" href={o.website} target="_blank" rel="noreferrer">
                {o.website.replace(/^https?:\/\/(www\.)?/, "")}
              </a>
            ) : (
              <Muted>{t("No website")}</Muted>
            )}
          </Detail>
          <Detail label={t("Open deals")}>
            <span className="num">{o.deals.filter((d) => stages[d.stage]?.open).length}</span>
          </Detail>
          <div className="col-span-3">
            <Detail label={t("Notes")}>
              {o.notes ? (
                <p className="whitespace-pre-line">{o.notes}</p>
              ) : (
                <Muted>{t("No notes")}</Muted>
              )}
            </Detail>
          </div>
        </dl>
      </section>

      <div className="grid grid-cols-2 gap-4">
        <section className="panel" aria-labelledby="org-contacts">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="org-contacts">{t("Contacts")}</h2>
            <button type="button" className="btn btn-quiet" onClick={() => setAddingContact(true)}>
              <Plus size={16} aria-hidden="true" />
              {t("New contact")}
            </button>
          </div>
          {o.contacts.length === 0 ? (
            <EmptyState compact icon={Users} message={t("No contacts at this organization yet.")} />
          ) : (
            <ul>
              {o.contacts.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between gap-3 border-t border-grid/70 py-2.5 first:border-0"
                >
                  <div>
                    <Link to={`/contacts/${c.id}`} className="font-medium hover:underline">
                      {c.name}
                    </Link>
                    <div className="text-sm text-ink-muted">{c.job_title ?? t("No job title")}</div>
                  </div>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel" aria-labelledby="org-deals">
          <h2 id="org-deals" className="mb-2 py-1.5">
            {t("Deals")}
          </h2>
          {o.deals.length === 0 ? (
            <EmptyState
              compact
              icon={BriefcaseBusiness}
              message={t("No deals with this organization yet.")}
            />
          ) : (
            <ul>
              {o.deals.map((d) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between gap-3 border-t border-grid/70 py-2.5 first:border-0"
                >
                  <div className="min-w-0">
                    <Link to={`/deals/${d.id}`} className="font-medium hover:underline">
                      {d.name}
                    </Link>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                      <span className="num">{dateLabel(d.close_date)}</span>
                      {d.is_late && <LateBadge closeDate={d.close_date} />}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StageBadge stage={d.stage} />
                    <span className="num w-24 text-right">{money(d.value_cents)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <OrganizationForm open={editing} onClose={() => setEditing(false)} organization={o} />
      <ContactForm
        open={addingContact}
        onClose={() => setAddingContact(false)}
        organizationId={o.id}
      />
      {impact && text && (
        <ConfirmDelete
          open
          onOpenChange={(open) => !open && setImpact(null)}
          title={text.title}
          description={text.body}
          deletedMessage={t("Organization deleted")}
          focusAfterDelete="new page"
          onConfirm={async () => {
            await api.del(`/organizations/${id}`);
            qc.removeQueries({ queryKey: ["organizations", id] });
            navigate("/organizations");
            await refresh();
          }}
        />
      )}
    </>
  );
}
