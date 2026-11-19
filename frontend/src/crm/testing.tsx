// Test helper: renders a CRM component with a query cache already filled, inside a data router.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";

export const STAGES = [
  { key: "new", name: "New", probability: 10, open: true },
  { key: "qualified", name: "Qualified", probability: 30, open: true },
  { key: "proposal", name: "Proposal", probability: 60, open: true },
  { key: "negotiation", name: "Negotiation", probability: 80, open: true },
  { key: "won", name: "Won", probability: 100, open: false },
  { key: "lost", name: "Lost", probability: 0, open: false },
];

export const ORGS = [
  { id: 1, name: "Alpha Supply", website: null, industry: null, contact_count: 2, open_deal_count: 1, open_value_cents: 0 },
  { id: 2, name: "Beta Foods", website: null, industry: null, contact_count: 1, open_deal_count: 1, open_value_cents: 0 },
];

export const CONTACTS = [
  { id: 11, name: "Ann Alpha", email: null, phone: null, job_title: "Buyer", status: "lead", organization_id: 1, organization_name: "Alpha Supply" },
  { id: 12, name: "Andy Alpha", email: null, phone: null, job_title: null, status: "lead", organization_id: 1, organization_name: "Alpha Supply" },
  { id: 21, name: "Bea Beta", email: null, phone: null, job_title: null, status: "lead", organization_id: 2, organization_name: "Beta Foods" },
  { id: 31, name: "Lone Wolf", email: null, phone: null, job_title: null, status: "lead", organization_id: null, organization_name: null },
];

const deal = (id: number, name: string, organization_id: number, contact_id: number | null) => ({
  id, name, organization_id, organization_name: organization_id === 1 ? "Alpha Supply" : "Beta Foods", contact_id, contact_name: null,
  stage: "new", value_cents: 100000, probability: 10, close_date: "2026-12-01", position: 0, is_late: false, expected_cents: 10000, next_follow_up: null, last_activity_on: "2026-11-01",
});
export const DEALS = [deal(101, "Alpha order", 1, 11), deal(201, "Beta order", 2, 21)];

/** `more` adds cache entries a test needs, as [queryKey, data] pairs. */
export function renderWithData(ui: ReactNode, more: [unknown[], unknown][] = []) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(["stages"], STAGES);
  qc.setQueryData(["organizations"], ORGS);
  qc.setQueryData(["contacts"], CONTACTS);
  qc.setQueryData(["deals"], DEALS);
  qc.setQueryData(["industries"], []);
  for (const [key, data] of more) qc.setQueryData(key, data);
  const router = createMemoryRouter([{ path: "/", element: ui }]);
  return render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
