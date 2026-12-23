import { Pencil, Plus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, useRefreshAll } from "../api";
import { t } from "../i18n";
import { Detail, Muted, PageHeader } from "../ui/AppLayout";
import { ConfirmDelete } from "../ui/ConfirmDelete";
import { LoadError, Loading } from "../ui/states";
import { memberName, useCompany, useMembers, type Company, type Member } from "./api";
import { CompanyForm, MemberForm } from "./CompanyForm";

function orNotSet(value: string | null, show: (v: string) => ReactNode = (v) => v) {
  return value ? show(value) : <Muted>{t("Not set")}</Muted>;
}

function Profile({ company: c }: { company: Company }) {
  return (
    <section className="panel mb-4" aria-label={t("Profile")}>
      <dl className="grid grid-cols-3 gap-x-6 gap-y-4">
        <Detail label={t("Name")}>{c.name}</Detail>
        <Detail label={t("Tax office")}>{orNotSet(c.tax_office)}</Detail>
        <Detail label={t("Tax number")}>
          {orNotSet(c.tax_number, (v) => (
            <span className="num">{v}</span>
          ))}
        </Detail>
        <Detail label={t("Phone")}>{orNotSet(c.phone)}</Detail>
        <Detail label={t("Email")}>
          {orNotSet(c.email, (v) => (
            // An address with no break in it wraps rather than run into the next column.
            <a className="link [overflow-wrap:anywhere]" href={`mailto:${v}`}>
              {v}
            </a>
          ))}
        </Detail>
        <Detail label={t("Website")}>
          {orNotSet(c.website, (v) => (
            <a className="link [overflow-wrap:anywhere]" href={v} target="_blank" rel="noreferrer">
              {v.replace(/^https?:\/\/(www\.)?/, "")}
            </a>
          ))}
        </Detail>
        <div className="col-span-3">
          <Detail label={t("Address")}>
            {orNotSet(c.address, (v) => (
              <p className="whitespace-pre-line">{v}</p>
            ))}
          </Detail>
        </div>
      </dl>
    </section>
  );
}

function MemberRow({ member: m, onRemove }: { member: Member; onRemove: () => void }) {
  return (
    <li className="flex items-center justify-between gap-3 border-t border-grid/70 py-2.5 first:border-0">
      <div className="min-w-0">
        <div className="font-medium">{memberName(m)}</div>
        <div className="text-sm text-ink-muted">
          {m.name && <span>{m.email}</span>}
          {m.name && !m.joined && " · "}
          {!m.joined && <span>{t("Not signed in yet")}</span>}
        </div>
      </div>
      {m.is_you ? (
        <span className="text-sm text-ink-muted">{t("You")}</span>
      ) : (
        <button
          type="button"
          className="btn btn-quiet !text-raspberry-strong"
          aria-label={t("Remove {{name}}", { name: memberName(m) })}
          data-remove-member={m.id}
          onClick={onRemove}
        >
          {t("Remove")}
        </button>
      )}
    </li>
  );
}

/** Company settings: the profile and the members, each changed in a dialog. */
export function CompanySettingsPage() {
  const company = useCompany();
  const members = useMembers();
  const refresh = useRefreshAll();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  // Where focus goes once a removal's dialog has closed: the next member's Remove, else the one
  // before it, else the Members heading. The button that opened the dialog went with its row.
  const focusAfter = useRef<number | "heading" | null>(null);
  useEffect(() => {
    const target = focusAfter.current;
    if (removing || target === null) return;
    focusAfter.current = null;
    const selector = target === "heading" ? "#company-members" : `[data-remove-member="${target}"]`;
    document.querySelector<HTMLElement>(selector)?.focus();
  }, [removing]);

  if (company.isPending || members.isPending) return <Loading />;
  if (!company.data || members.data === undefined)
    return <LoadError error={company.error ?? members.error} />;

  return (
    <>
      <PageHeader
        title={t("Company settings")}
        sub={company.data.name}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}>
            <Pencil size={16} aria-hidden="true" />
            {t("Edit")}
          </button>
        }
      />
      <Profile company={company.data} />
      <section className="panel" aria-labelledby="company-members">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="company-members" tabIndex={-1}>
            {t("Members")}
          </h2>
          <button type="button" className="btn btn-quiet" onClick={() => setAdding(true)}>
            <Plus size={16} aria-hidden="true" />
            {t("Add member")}
          </button>
        </div>
        <ul>
          {members.data.map((m) => (
            <MemberRow key={m.id} member={m} onRemove={() => setRemoving(m)} />
          ))}
        </ul>
      </section>

      <CompanyForm open={editing} onClose={() => setEditing(false)} company={company.data} />
      <MemberForm open={adding} onClose={() => setAdding(false)} />
      {removing && (
        <ConfirmDelete
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          title={t("Remove {{name}}?", { name: memberName(removing) })}
          description={t("They'll no longer see this company's data.")}
          confirmLabel={t("Remove")}
          busyLabel={t("Removing…")}
          deletedMessage={t("Member removed")}
          onConfirm={async () => {
            const others = members.data.filter((m) => !m.is_you);
            const at = others.findIndex((m) => m.id === removing.id);
            const next = others[at + 1] ?? others[at - 1];
            await api.del(`/company/members/${removing.id}`);
            await refresh();
            focusAfter.current = next ? next.id : "heading";
          }}
        />
      )}
    </>
  );
}
