import { t } from "../../i18n";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api, errorMessage, useRefreshAll } from "../../api";
import { money } from "../../format";
import { PageHeader } from "../../ui/AppLayout";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { DataTable, type TableColumn } from "../../ui/DataTable";
import { LoadError, Loading } from "../../ui/states";
import {
  organizationDeleteText,
  useOrganizations,
  type Organization,
  type OrganizationImpact,
  type OrganizationRow,
} from "./api";
import { OrganizationForm } from "./OrganizationForm";

const columns: TableColumn<OrganizationRow>[] = [
  { id: "name", accessorKey: "name", header: () => t("Name"), sortingFn: "text" },
  {
    id: "industry",
    accessorFn: (r) => r.industry ?? "",
    header: () => t("Industry"),
    cell: (c) => c.getValue<string>() || <span className="text-ink-muted">–</span>,
  },
  {
    id: "website",
    accessorFn: (r) => (r.website ?? "").replace(/^https?:\/\/(www\.)?/, ""),
    header: () => t("Website"),
    cell: (c) => <span className="text-ink-muted">{c.getValue<string>() || "–"}</span>,
  },
  {
    id: "contacts",
    accessorKey: "contact_count",
    header: () => t("Contacts"),
    enableGlobalFilter: false,
    meta: { numeric: true },
  },
  {
    id: "open_deals",
    accessorKey: "open_deal_count",
    header: () => t("Open deals"),
    enableGlobalFilter: false,
    meta: { numeric: true },
  },
  {
    id: "open_value",
    accessorKey: "open_value_cents",
    header: () => t("Open value"),
    enableGlobalFilter: false,
    meta: { numeric: true },
    cell: (c) => money(c.getValue<number>()),
  },
];

export function OrganizationsPage() {
  const list = useOrganizations();
  const qc = useQueryClient();
  const refresh = useRefreshAll();
  const [editing, setEditing] = useState<Organization | null | undefined>(undefined); // undefined = closed, null = new
  const [deleting, setDeleting] = useState<{
    row: OrganizationRow;
    impact: OrganizationImpact;
    focusAfter: () => HTMLElement | null;
  } | null>(null);

  const newButton = (
    <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
      <Plus size={18} aria-hidden="true" />
      {t("New organization")}
    </button>
  );

  return (
    <>
      <PageHeader title={t("Organizations")} actions={newButton} />
      {list.isPending ? (
        <Loading />
      ) : list.data === undefined ? (
        <LoadError error={list.error} />
      ) : (
        <DataTable
          rows={list.data}
          columns={columns}
          noun="organizations"
          icon={Building2}
          hrefFor={(r) => `/organizations/${r.id}`}
          defaultSort={{ id: "name" }}
          newAction={newButton}
          onEdit={(row) =>
            qc
              .fetchQuery({
                queryKey: ["organizations", row.id],
                queryFn: () => api.get<Organization>(`/organizations/${row.id}`),
              })
              .then(setEditing, (e) => toast.error(errorMessage(e)))
          }
          onDelete={(row, focusAfter) =>
            api.get<OrganizationImpact>(`/organizations/${row.id}/delete-impact`).then(
              (impact) => setDeleting({ row, focusAfter, impact }),
              (e) => toast.error(errorMessage(e)),
            )
          }
        />
      )}
      <OrganizationForm
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        organization={editing ?? undefined}
      />
      {deleting && (
        <ConfirmDelete
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          title={organizationDeleteText(deleting.row.name, deleting.impact).title}
          description={organizationDeleteText(deleting.row.name, deleting.impact).body}
          deletedMessage={t("Organization deleted")}
          focusAfterDelete={deleting.focusAfter}
          onConfirm={async () => {
            await api.del(`/organizations/${deleting.row.id}`);
            await refresh();
          }}
        />
      )}
    </>
  );
}
