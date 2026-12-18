import type { RouteObject } from "react-router";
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
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
