import { Landmark } from "lucide-react";
import { NavLink } from "react-router";
import { t } from "../i18n";
import { PageHeader } from "../ui/AppLayout";
import { EmptyState } from "../ui/states";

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
    soon: () =>
      t("Coming soon: every entry in the books, newest first, each linked to its invoice or bill."),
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
      <section className="panel">
        <EmptyState icon={Landmark} message={REPORTS[report].soon()} />
      </section>
    </>
  );
}
