// Test helpers: a CRM component with a query cache already filled, or the whole app against a
// fake backend.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { keepLocalSession, stopAuth, type Account } from "../auth";
import { routes } from "../routes";

/**
 * The wait for a file's `beforeAll` warm-up, the first whole-app render (about 0.8 s alone). Under a
 * full `npm run check` it outlasted the tests' own 900 ms (`asyncUtilTimeout`) and the whole file
 * was skipped, `organizations.test.tsx` once and `quotes.test.tsx` once (29 Dec 2026). Vitest's
 * hook limit is 10 s; the tests keep their 900 ms.
 */
export const WARM_UP = { timeout: 5_000 };

// Each test starts signed out, with nothing in storage, as after closing the browser, even when a
// warm-up before it signed in.
function closeTheBrowser() {
  stopAuth();
  localStorage.clear();
}
beforeEach(closeTheBrowser);
afterEach(closeTheBrowser);

/** The two local accounts, as the backend's local mode has them. */
export const AYSE: Account = { id: "local-ayse", email: "ayse@ordo.local", name: "Ayşe Demir" };
export const SAM: Account = { id: "local-sam", email: "sam@ordo.local", name: null };
const TOKENS: Record<string, string> = { [AYSE.email]: "token-ayse", [SAM.email]: "token-sam" };

export const STAGES = [
  { key: "new", name: "New", probability: 10, open: true },
  { key: "qualified", name: "Qualified", probability: 30, open: true },
  { key: "proposal", name: "Proposal", probability: 60, open: true },
  { key: "negotiation", name: "Negotiation", probability: 80, open: true },
  { key: "won", name: "Won", probability: 100, open: false },
  { key: "lost", name: "Lost", probability: 0, open: false },
];

export const ORGS = [
  {
    id: 1,
    name: "Alpha Supply",
    website: null,
    industry: null,
    contact_count: 2,
    open_deal_count: 1,
    open_value_cents: 0,
    created_at: "2026-11-02T10:00:00",
    created_by_name: "Ayşe Demir",
  },
  {
    id: 2,
    name: "Beta Foods",
    website: null,
    industry: null,
    contact_count: 1,
    open_deal_count: 1,
    open_value_cents: 0,
    created_at: "2026-11-01T09:00:00",
    created_by_name: null,
  },
];

export const CONTACTS = [
  {
    id: 11,
    name: "Ann Alpha",
    email: null,
    phone: null,
    job_title: "Buyer",
    status: "lead",
    organization_id: 1,
    organization_name: "Alpha Supply",
    created_at: "2026-11-03T11:00:00",
    created_by_name: "Ayşe Demir",
  },
  {
    id: 12,
    name: "Andy Alpha",
    email: null,
    phone: null,
    job_title: null,
    status: "lead",
    organization_id: 1,
    organization_name: "Alpha Supply",
    created_at: "2026-11-03T11:00:00",
    created_by_name: null,
  },
  {
    id: 21,
    name: "Bea Beta",
    email: null,
    phone: null,
    job_title: null,
    status: "lead",
    organization_id: 2,
    organization_name: "Beta Foods",
    created_at: "2026-11-03T11:00:00",
    created_by_name: null,
  },
  {
    id: 31,
    name: "Lone Wolf",
    email: null,
    phone: null,
    job_title: null,
    status: "lead",
    organization_id: null,
    organization_name: null,
    created_at: "2026-11-03T11:00:00",
    created_by_name: "sam@ordo.local",
  },
];

const deal = (id: number, name: string, organization_id: number, contact_id: number | null) => ({
  id,
  name,
  organization_id,
  organization_name: organization_id === 1 ? "Alpha Supply" : "Beta Foods",
  contact_id,
  contact_name: null,
  stage: "new",
  value_cents: 100000,
  probability: 10,
  close_date: "2026-12-01",
  position: 0,
  is_late: false,
  expected_cents: 10000,
  next_follow_up: null,
  last_activity_on: "2026-11-01",
  created_at: "2026-11-01T09:30:00",
  created_by_name: id === 101 ? "Ayşe Demir" : null,
});
export const PRODUCTS = [
  {
    id: 1,
    name: "Steel shelving",
    description: "Five shelves",
    unit_price_cents: 18900,
    archived: false,
  },
  { id: 2, name: "Pallet wrap", description: null, unit_price_cents: 2490, archived: false },
  {
    id: 3,
    name: "Fluorescent tube",
    description: "Replaced by LED",
    unit_price_cents: 499,
    archived: true,
  },
];

export const DEALS = [deal(101, "Alpha order", 1, 11), deal(201, "Beta order", 2, 21)];

/** `more` adds cache entries a test needs, as [queryKey, data] pairs. */
export function renderWithData(ui: ReactNode, more: [unknown[], unknown][] = []) {
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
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

export const ACTIVITY = {
  id: 1,
  kind: "call",
  description: "Called about pricing",
  happened_at: "2026-11-15T09:00:00",
  contact_id: 11,
  contact_name: "Ann Alpha",
  deal_id: 101,
  deal_name: "Alpha order",
  deal_value_cents: 100000,
  organization_name: "Alpha Supply",
  contact_deleted: false,
  deal_deleted: false,
  from_stage: null,
  to_stage: null,
  follow_up_date: null,
  follow_up_done: false,
  created_at: "2026-11-15T09:05:00",
  created_by_name: "Ayşe Demir",
};

const MONTHS = Array.from({ length: 12 }, (_, i) => {
  const month = `${i < 1 ? 2025 : 2026}-${String(((i + 11) % 12) + 1).padStart(2, "0")}`;
  return {
    month,
    revenue_cents: i * 10000,
    won: i % 3,
    lost: i % 2,
    expected_cents: 5000,
    future: false,
  };
});

export const DASHBOARD = {
  period: "last_12_months",
  today: "2026-11-18",
  months: MONTHS,
  revenue_won_cents: 660000,
  deals_won: 11,
  deals_lost: 6,
  win_rate_percent: 65,
  open: {
    count: 2,
    value_cents: 200000,
    expected_cents: 20000,
    late_count: 1,
    by_stage: [{ stage: "new", count: 2, value_cents: 200000, expected_cents: 20000 }],
  },
  funnel: STAGES.slice(0, 5).map((s) => ({
    stage: s.key,
    count: 4,
    value_cents: 400000,
    moved_on_percent: s.key === "won" ? null : 50,
  })),
  follow_ups: {
    overdue: [{ ...ACTIVITY, id: 2, follow_up_date: "2026-11-10" }],
    today: [{ ...ACTIVITY, id: 3, follow_up_date: "2026-11-18" }],
    upcoming: [{ ...ACTIVITY, id: 4, follow_up_date: "2026-11-25" }],
  },
  overdue_count: 1,
  recent: [
    ACTIVITY,
    {
      ...ACTIVITY,
      id: 5,
      kind: "stage_change",
      description: "Moved",
      from_stage: "new",
      to_stage: "won",
    },
    { ...ACTIVITY, id: 6, contact_id: null, deal_id: null, deal_deleted: true },
  ],
};

/** Ayşe's company, as GET /company answers for her. */
export const COMPANY = {
  id: 1,
  name: "Ordo Sample Wholesale",
  address: null,
  tax_office: null,
  tax_number: null,
  phone: null,
  email: null,
  website: null,
};

export const MEMBERS = [
  { id: 1, email: AYSE.email, name: AYSE.name, joined: true, is_you: true },
  { id: 2, email: SAM.email, name: null, joined: true, is_you: false },
];

/** A request as fakeServer() saw it, with the token from its Authorization header. */
export type FakeRequest = { method: string; path: string; body: unknown; token: string | null };

/** The backend's local sign-in: either account with the password "ordo-local". */
export function localSignIn({ body }: Pick<FakeRequest, "body">) {
  const { email, password } = body as { email: string; password: string };
  const user = [AYSE, SAM].find((a) => a.email === email);
  if (!user || password !== "ordo-local")
    return status(401, {
      error: { code: "wrong_password", message: "Wrong email or password.", fields: {} },
    });
  return { access_token: TOKENS[user.email], user };
}

/**
 * The backend's answers, by "METHOD /path"; a GET may leave out its query string. An answer can
 * be a function of the request, and can be a promise, to answer later.
 */
export const REPLIES: Record<string, unknown> = {
  "GET /health": { ok: true, today: "2026-11-18", auth: { mode: "local" } },
  "GET /copilot": { available: true, model: "openrouter/free" },
  "POST /local/sign-in": localSignIn,
  "GET /company": { company: COMPANY },
  "GET /company/members": MEMBERS,
  "GET /stages": STAGES,
  "GET /deals": DEALS,
  "GET /contacts": CONTACTS,
  "GET /organizations": ORGS,
  "GET /organizations/industries": ["Food", "Retail"],
  "GET /products": PRODUCTS,
  "GET /products/1": {
    ...PRODUCTS[0],
    created_at: "2026-11-10T09:00:00",
    created_by_name: "Ayşe Demir",
  },
  "GET /products/3": { ...PRODUCTS[2], created_at: "2026-10-01T09:00:00", created_by_name: null },
  "GET /activities": [ACTIVITY],
  "GET /dashboard": DASHBOARD,
  "GET /deals/101": { ...DEALS[0], contact_name: "Ann Alpha" },
  "GET /contacts/11": { ...CONTACTS[0], email: "ann@alpha.test", phone: "+90 555 0000", deals: [] },
  "GET /organizations/1": {
    ...ORGS[0],
    notes: "Pays on time",
    contacts: [{ id: 11, name: "Ann Alpha", job_title: "Buyer", status: "lead" }],
    deals: [],
  },
};

/** A reply with a status other than 200. */
export const status = (code: number, body: unknown = {}) => ({ __status: code, body });

/**
 * Stands in for the backend: answers from REPLIES plus `replies`, and records every request.
 * An unknown GET is a 404; an unknown save or delete succeeds with an empty object.
 */
export function fakeServer(replies: Record<string, unknown> = {}) {
  const all = { ...REPLIES, ...replies };
  const requests: FakeRequest[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const path = url.replace(/^\/api/, "");
    const bearer = new Headers(init.headers).get("Authorization");
    const request: FakeRequest = {
      method,
      path,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      token: bearer?.replace(/^Bearer /, "") ?? null,
    };
    requests.push(request);
    const key = [`${method} ${path}`, `${method} ${path.split("?")[0]}`].find((k) => k in all);
    const answer = key ? all[key] : method === "GET" ? status(404, notFound) : {};
    const found = await (typeof answer === "function" ? answer(request) : answer);
    const reply = found as { __status?: number; body?: unknown };
    const code = reply?.__status ?? 200;
    return new Response(JSON.stringify(reply?.__status ? reply.body : found), { status: code });
  });
  return requests;
}
const notFound = { error: { code: "not_found", message: "Not found", fields: {} } };

/** The whole app at `path`, talking to fakeServer(), signed in as Ayşe unless `signedIn` is false. */
/** `staleTime` 5_000 is the app's own (`main.tsx`): a list come back to within it is the cached one. */
export function renderApp(
  path: string,
  { signedIn = true, staleTime = 0 }: { signedIn?: boolean; staleTime?: number } = {},
) {
  if (signedIn) keepLocalSession({ access_token: TOKENS[AYSE.email], user: AYSE });
  // React Router builds a Request on every navigation, and Node's Request refuses jsdom's AbortSignal.
  vi.stubGlobal(
    "Request",
    class extends Request {
      constructor(input: RequestInfo | URL, init: RequestInit = {}) {
        super(input, { ...init, signal: undefined });
      }
    },
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

/** Picks Edit or Delete from a table row's "⋯" menu. */
export async function rowAction(name: string, action: "Edit" | "Delete") {
  await userEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  await userEvent.click(await screen.findByRole("menuitem", { name: action }));
}

/**
 * Confirms the delete dialog by keyboard, as someone without a mouse would: focus starts on
 * Cancel, Tab moves to the dialog's Delete (or `label`), and Enter presses it.
 */
export async function confirmDeleteByKeyboard(label = "Delete") {
  const dialog = await screen.findByRole("alertdialog");
  await waitFor(() => expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus());
  await userEvent.tab();
  expect(within(dialog).getByRole("button", { name: label })).toHaveFocus();
  await userEvent.keyboard("{Enter}");
}

/** Waits for the list a delete went back to: its table has a row besides the headings. */
export async function listShown() {
  await waitFor(() => expect(screen.getAllByRole("row").length).toBeGreaterThan(1));
}

/**
 * The requests made after the DELETE of `path` for the deleted record (`path` itself) or for
 * anything whose query names it (`timeline`, such as "deal_id=101"): there should be none.
 */
export function askedAfterDelete(requests: FakeRequest[], path: string, timeline?: string) {
  const deleted = requests.findIndex((r) => r.method === "DELETE" && r.path === path);
  if (deleted < 0) throw new Error(`No DELETE ${path}`);
  return requests
    .slice(deleted + 1)
    .filter(
      (r) =>
        r.method === "GET" &&
        (r.path === path ||
          r.path.startsWith(`${path}/`) ||
          (timeline !== undefined && r.path.includes(timeline))),
    )
    .map((r) => `${r.method} ${r.path}`);
}

/** Replies for a list at `path` whose record `id` goes from it once it's deleted, as the backend does. */
export function losing<T extends { id: number }>(path: string, rows: T[], id: number) {
  let gone = false;
  return {
    [`GET ${path}`]: () => (gone ? rows.filter((r) => r.id !== id) : rows),
    [`DELETE ${path}/${id}`]: () => {
      gone = true;
      return {};
    },
  };
}
