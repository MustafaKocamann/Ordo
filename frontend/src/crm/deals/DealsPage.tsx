import { t } from "../../i18n";
import { BriefcaseBusiness, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { api, errorMessage, useRefreshAll } from "../../api";
import { dateLabel, money, percent } from "../../format";
import { PageHeader } from "../../ui/AppLayout";
import { LateBadge, StageBadge } from "../../ui/badges";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { DataTable, type TableColumn } from "../../ui/DataTable";
import { LoadError, Loading } from "../../ui/states";
import {
  dealDeleteText,
  useDeals,
  useStageMap,
  useStageName,
  type Deal,
  type DealImpact,
} from "./api";
import { DealForm } from "./DealForm";

const muted = (v: string) => v || <span className="text-ink-muted">–</span>;

export function DealsPage() {
  const list = useDeals();
  const stages = useStageMap();
  const stageName = useStageName();
  const refresh = useRefreshAll();
  const [editing, setEditing] = useState<Deal | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<{
    row: Deal;
    impact: DealImpact;
    focusAfter: () => HTMLElement | null;
  } | null>(null);

  const columns = useMemo<TableColumn<Deal>[]>(
    () => [
      { id: "name", accessorKey: "name", header: () => t("Name"), sortingFn: "text" },
      {
        id: "organization",
        accessorFn: (r) => r.organization_name ?? "",
        header: () => t("Organization"),
        cell: (c) => muted(c.getValue<string>()),
      },
      {
        id: "contact",
        accessorFn: (r) => r.contact_name ?? "",
        header: () => t("Main contact"),
        cell: (c) => muted(c.getValue<string>()),
      },
      {
        id: "stage",
        accessorFn: (r) => stageName(r.stage),
        sortingFn: (a, b) =>
          Object.keys(stages).indexOf(a.original.stage) -
          Object.keys(stages).indexOf(b.original.stage),
        header: () => t("Stage"),
        cell: (c) => <StageBadge stage={c.row.original.stage} />,
      },
      {
        id: "value",
        accessorKey: "value_cents",
        header: () => t("Value"),
        enableGlobalFilter: false,
        meta: { numeric: true },
        cell: (c) => money(c.getValue<number>()),
      },
      {
        id: "probability",
        accessorKey: "probability",
        header: () => t("Probability"),
        enableGlobalFilter: false,
        meta: { numeric: true },
        cell: (c) => percent(c.getValue<number>()),
      },
      {
        id: "close_date",
        accessorKey: "close_date",
        header: () => t("Close date"),
        enableGlobalFilter: false,
        cell: (c) => (
          <span className="flex flex-wrap items-center gap-2">
            <span
              className={`num whitespace-nowrap ${c.row.original.is_late ? "text-raspberry-strong" : ""}`}
            >
              {dateLabel(c.getValue<string>())}
            </span>
            {c.row.original.is_late && <LateBadge closeDate={c.row.original.close_date} />}
          </span>
        ),
      },
    ],
    [stages, stageName],
  );

  const newButton = (
    <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
      <Plus size={18} aria-hidden="true" />
      {t("New deal")}
    </button>
  );
  const text = deleting && dealDeleteText(deleting.row.name, deleting.impact);

  return (
    <>
      <PageHeader title={t("Deals")} actions={newButton} />
      {list.isPending ? (
        <Loading />
      ) : list.data === undefined ? (
        <LoadError error={list.error} />
      ) : (
        <DataTable
          rows={list.data}
          columns={columns}
          noun="deals"
          icon={BriefcaseBusiness}
          hrefFor={(r) => `/deals/${r.id}`}
          defaultSort={{ id: "close_date" }}
          newAction={newButton}
          onEdit={(row) => setEditing(row)}
          onDelete={(row, focusAfter) =>
            api.get<DealImpact>(`/deals/${row.id}/delete-impact`).then(
              (impact) => setDeleting({ row, focusAfter, impact }),
              (e) => toast.error(errorMessage(e)),
            )
          }
        />
      )}
      <DealForm
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        deal={editing ?? undefined}
      />
      {deleting && text && (
        <ConfirmDelete
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          title={text.title}
          description={text.body}
          deletedMessage={t("Deal deleted")}
          focusAfterDelete={deleting.focusAfter}
          onConfirm={async () => {
            await api.del(`/deals/${deleting.row.id}`);
            await refresh();
          }}
        />
      )}
    </>
  );
}
