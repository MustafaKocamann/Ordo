import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { t } from "../i18n";
import { PageHeader } from "../ui/AppLayout";
import { JournalPage } from "./JournalPage";

/** The four pages, in the order of the row of links. */
const PAGES = {
  "profit-and-loss": () => t("Profit and loss"),
  "balance-sheet": () => t("Balance sheet"),
  journal: () => t("Journal"),
  "aged-balances": () => t("Aged balances"),
};

export type AccountingPath = keyof typeof PAGES;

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

/** The Journal, under its heading and the row of links. */
export function AccountingPage() {
  return (
    <AccountingShell page="journal">
      <JournalPage />
    </AccountingShell>
  );
}
