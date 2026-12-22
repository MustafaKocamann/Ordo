import { Landmark } from "lucide-react";
import { NavLink } from "react-router";
import { t } from "../i18n";
import { PageHeader } from "../ui/AppLayout";
import { EmptyState } from "../ui/states";
import { JournalPage } from "./JournalPage";

const REPORTS = {
  "profit-and-loss": {
    name: () => t("Profit and loss"),
    soon: () =>
      t(
        "Coming soon: what the business earned and spent each month, and the profit or loss that leaves.",
      ),
  },
  "balance-sheet": {
    name: () => t("Balance sheet"),
    soon: () => t("Coming soon: what the business owns and owes on any day you choose."),
  },
  journal: {
    name: () => t("Journal"),
    soon: null,
  },
  "aged-balances": {
    name: () => t("Aged balances"),
    soon: () =>
      t(
        "Coming soon: what customers owe us and what we owe suppliers, by how long it has been due.",
      ),
  },
};

export type Report = keyof typeof REPORTS;

function ComingSoon({ report }: { report: Exclude<Report, "journal"> }) {
  return (
    <section className="panel">
      <EmptyState icon={Landmark} message={REPORTS[report].soon()} />
    </section>
  );
}

export function AccountingPage({ report }: { report: Report }) {
  return (
    <>
      <PageHeader title={REPORTS[report].name()} />
      <nav aria-label={t("Accounting")} className="seg mb-5">
        {Object.entries(REPORTS).map(([path, { name }]) => (
          <NavLink key={path} to={`/accounting/${path}`}>
            {name()}
          </NavLink>
        ))}
      </nav>
      {report === "journal" ? <JournalPage /> : <ComingSoon report={report} />}
    </>
  );
}
