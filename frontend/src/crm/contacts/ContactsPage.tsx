import { t } from "../../i18n";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { api, errorMessage, useRefreshAll } from "../../api";
import { useAddressParams } from "../../ui/address";
import { PageHeader } from "../../ui/AppLayout";
import { STATUS_LABEL, StatusBadge } from "../../ui/badges";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { DataTable, type TableColumn } from "../../ui/DataTable";
import { Segmented } from "../../ui/fields";
import { LoadError, Loading } from "../../ui/states";
import {
  contactDeleteText,
  STATUSES,
  useContacts,
  type ContactImpact,
  type ContactRow,
} from "./api";
import { ContactForm } from "./ContactForm";

const muted = (v: string) => v || <span className="text-ink-muted">–</span>;

const columns: TableColumn<ContactRow>[] = [
  { id: "name", accessorKey: "name", header: () => t("Name"), sortingFn: "text" },
  {
    id: "organization",
    accessorFn: (r) => r.organization_name ?? "",
    header: () => t("Organization"),
    cell: (c) => muted(c.getValue<string>()),
  },
  {
    id: "job_title",
    accessorFn: (r) => r.job_title ?? "",
    header: () => t("Job title"),
    cell: (c) => muted(c.getValue<string>()),
  },
  {
    id: "email",
    accessorFn: (r) => r.email ?? "",
    header: () => t("Email"),
    cell: (c) => muted(c.getValue<string>()),
  },
  {
    id: "phone",
    accessorFn: (r) => r.phone ?? "",
    header: () => t("Phone"),
    cell: (c) => <span className="num">{muted(c.getValue<string>())}</span>,
  },
  {
    id: "status",
    accessorFn: (r) => t(STATUS_LABEL[r.status]),
    header: () => t("Status"),
    cell: (c) => <StatusBadge status={c.row.original.status} />,
  },
];

type Filter = "all" | (typeof STATUSES)[number];

export function ContactsPage() {
  const list = useContacts();
  const qc = useQueryClient();
  const refresh = useRefreshAll();
  const [params, change] = useAddressParams();
  const status = (params.get("status") ?? "all") as Filter;
  const [editing, setEditing] = useState<ContactRow | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<{
    row: ContactRow;
    impact: ContactImpact;
    focusAfter: () => HTMLElement | null;
  } | null>(null);

  const setStatus = (s: Filter) =>
    change((next) => {
      if (s === "all") next.delete("status");
      else next.set("status", s);
    });

  const rows = useMemo(
    () => (list.data ?? []).filter((c) => status === "all" || c.status === status),
    [list.data, status],
  );
  const counts = useMemo(() => {
    const out: Record<string, number> = { all: list.data?.length ?? 0 };
    for (const c of list.data ?? []) out[c.status] = (out[c.status] ?? 0) + 1;
    return out;
  }, [list.data]);

  const newButton = (
    <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
      <Plus size={18} aria-hidden="true" />
      {t("New contact")}
    </button>
  );

  const filterOptions: { value: Filter; label: React.ReactNode }[] = [
    {
      value: "all",
      label: (
        <>
          {t("All")} <span className="num opacity-80">{counts.all}</span>
        </>
      ),
    },
    ...STATUSES.map((s) => ({
      value: s as Filter,
      label: (
        <>
          {t(STATUS_LABEL[s])} <span className="num opacity-80">{counts[s] ?? 0}</span>
        </>
      ),
    })),
  ];

  const text = deleting && contactDeleteText(deleting.row.name, deleting.impact);

  return (
    <>
      <PageHeader title={t("Contacts")} actions={newButton} />
      {list.isPending ? (
        <Loading />
      ) : list.data === undefined ? (
        <LoadError error={list.error} />
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          noun="contacts"
          icon={Users}
          hrefFor={(r) => `/contacts/${r.id}`}
          defaultSort={{ id: "name" }}
          newAction={newButton}
          filtered={status !== "all" && (list.data?.length ?? 0) > 0}
          onClearFilter={() => setStatus("all")}
          toolbar={
            <Segmented
              label={t("Status")}
              onPanel
              options={filterOptions}
              value={status}
              onChange={setStatus}
            />
          }
          onEdit={(row) => setEditing(row)}
          onDelete={(row, focusAfter) =>
            qc
              .fetchQuery({
                queryKey: ["contact-impact", row.id],
                queryFn: () => api.get<ContactImpact>(`/contacts/${row.id}/delete-impact`),
                staleTime: 0,
              })
              .then(
                (impact) => setDeleting({ row, focusAfter, impact }),
                (e) => toast.error(errorMessage(e)),
              )
          }
        />
      )}
      <ContactForm
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        contact={editing ?? undefined}
      />
      {deleting && text && (
        <ConfirmDelete
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          title={text.title}
          description={text.body}
          deletedMessage={t("Contact deleted")}
          focusAfterDelete={deleting.focusAfter}
          onConfirm={async () => {
            await api.del(`/contacts/${deleting.row.id}`);
            await refresh();
          }}
        />
      )}
    </>
  );
}
