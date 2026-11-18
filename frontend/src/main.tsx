import "@fontsource/instrument-sans/400.css";
import "@fontsource/instrument-sans/500.css";
import "@fontsource/instrument-sans/600.css";
import "@fontsource/instrument-sans/700.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/600.css";
import "./styles.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { ContactPage } from "./crm/contacts/ContactPage";
import { ContactsPage } from "./crm/contacts/ContactsPage";
import { DealPage } from "./crm/deals/DealPage";
import { DealsPage } from "./crm/deals/DealsPage";
import { OrganizationPage } from "./crm/organizations/OrganizationPage";
import { OrganizationsPage } from "./crm/organizations/OrganizationsPage";
import { AppLayout, PageHeader } from "./ui/AppLayout";
import { NotFoundPage, RouteError } from "./ui/states";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 5_000 },
    mutations: { retry: false },
  },
});

function Placeholder({ title }: { title: string }) {
  return <PageHeader title={title} />;
}

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Placeholder title="Dashboard" /> },
      { path: "pipeline", element: <Placeholder title="Pipeline" /> },
      { path: "deals", element: <DealsPage /> },
      { path: "deals/:id", element: <DealPage /> },
      { path: "contacts", element: <ContactsPage /> },
      { path: "contacts/:id", element: <ContactPage /> },
      { path: "organizations", element: <OrganizationsPage /> },
      { path: "organizations/:id", element: <OrganizationPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
