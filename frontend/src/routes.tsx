import { Navigate, type RouteObject } from "react-router";
import { DashboardPage } from "./crm/dashboard/DashboardPage";
import { ContactPage } from "./crm/contacts/ContactPage";
import { ContactsPage } from "./crm/contacts/ContactsPage";
import { DealPage } from "./crm/deals/DealPage";
import { DealsPage } from "./crm/deals/DealsPage";
import { PipelinePage } from "./crm/pipeline/PipelinePage";
import { OrganizationPage } from "./crm/organizations/OrganizationPage";
import { OrganizationsPage } from "./crm/organizations/OrganizationsPage";
import { ProductPage } from "./crm/products/ProductPage";
import { ProductsPage } from "./crm/products/ProductsPage";
import { LedgerPage } from "./accounting/LedgerPage";
import { AccountingPage } from "./accounting/pages";
import { AgedBalancesPage } from "./accounting/AgedBalancesPage";
import { BalanceSheetPage } from "./accounting/BalanceSheetPage";
import { ProfitLossPage } from "./accounting/ProfitLossPage";
import { BillPage } from "./billing/bills/BillPage";
import { BillsPage } from "./billing/bills/BillsPage";
import { InvoicePage, InvoicesPage } from "./billing/invoices/pages";
import { QuotePage, QuotesPage } from "./billing/quotes/pages";
import { CompanySettingsPage } from "./company/CompanySettingsPage";
import { ImportPage } from "./imports/ImportPage";
import { AppLayout } from "./ui/AppLayout";
import { AuthGate } from "./ui/AuthGate";
import { NotFoundPage, RouteError } from "./ui/states";

/**
 * Every screen, behind the sign-in gate and under the app layout. main.tsx serves them; the
 * tests render them in memory.
 */
export const routes: RouteObject[] = [
  {
    element: <AuthGate />,
    errorElement: <RouteError />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "pipeline", element: <PipelinePage /> },
          { path: "deals", element: <DealsPage /> },
          { path: "deals/:id", element: <DealPage /> },
          { path: "contacts", element: <ContactsPage /> },
          { path: "contacts/:id", element: <ContactPage /> },
          { path: "organizations", element: <OrganizationsPage /> },
          { path: "organizations/:id", element: <OrganizationPage /> },
          { path: "products", element: <ProductsPage /> },
          { path: "products/:id", element: <ProductPage /> },
          { path: "quotes", element: <QuotesPage /> },
          { path: "quotes/new", element: <QuotePage /> },
          { path: "quotes/:id", element: <QuotePage /> },
          { path: "bills", element: <BillsPage /> },
          { path: "bills/:id", element: <BillPage /> },
          { path: "invoices", element: <InvoicesPage /> },
          { path: "invoices/new", element: <InvoicePage /> },
          { path: "invoices/:id", element: <InvoicePage /> },
          {
            path: "accounting",
            element: <Navigate to="/accounting/profit-and-loss" replace />,
          },
          {
            path: "accounting/profit-and-loss",
            element: <ProfitLossPage />,
          },
          { path: "accounting/balance-sheet", element: <BalanceSheetPage /> },
          { path: "accounting/journal", element: <AccountingPage /> },
          { path: "accounting/aged-balances", element: <AgedBalancesPage /> },
          { path: "accounting/accounts/:account", element: <LedgerPage /> },
          { path: "settings/company", element: <CompanySettingsPage /> },
          { path: "import", element: <ImportPage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
