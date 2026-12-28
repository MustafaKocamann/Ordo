import { Landmark } from "lucide-react";
import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { t } from "../i18n";
import { PageHeader } from "../ui/AppLayout";
import { EmptyState } from "../ui/states";
import { JournalPage } from "./JournalPage";

/** The four pages, in the order of the row of links. */
const PAGES = {
  "profit-and-loss": () => t("Profit and loss"),
  "balance-sheet": () => t("Balance sheet"),
  journal: () => t("Journal"),
  "aged-balances": () => t("Aged balances"),
};

export type AccountingPath = keyof typeof PAGES;

/** The reports still to come, with what each will show. */
const REPORTS = {
  "balance-sheet": () => t("Coming soon: what the business owns and owes on any day you choose."),
  "aged-balances": () =>
    t("Coming soon: what customers owe us and what we owe suppliers, by how long it has been due."),
};

export type Report = keyof typeof REPORTS | "journal";

/** What every Accounting page has: its name as the heading, and the row of links to the four. */
export function AccountingShell({
  page,
  sub,
  children,
}: {
  page: AccountingPath;
  sub?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <PageHeader title={PAGES[page]()} sub={sub} />
      <nav aria-label={t("Accounting")} className="seg mb-5">
        {Object.entries(PAGES).map(([path, name]) => (
          <NavLink key={path} to={`/accounting/${path}`}>
            {name()}
          </NavLink>
        ))}
      </nav>
      {children}
    </>
  );
}

export function AccountingPage({ report }: { report: Report }) {
  return (
    <AccountingShell page={report}>
      {report === "journal" ? (
        <JournalPage />
      ) : (
        <section className="panel">
          <EmptyState icon={Landmark} message={REPORTS[report]()} />
        </section>
      )}
    </AccountingShell>
  );
}
