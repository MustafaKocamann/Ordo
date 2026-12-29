import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../../auth";
import {
  askedAfterDelete,
  confirmDeleteByKeyboard,
  DEALS,
  fakeServer,
  losing,
  renderApp,
  rowAction,
  status,
  WARM_UP,
} from "../testing";

const IMPACT = { activities: 2, activities_on_contacts: 1, activities_dashboard_only: 0 };
const ALPHA_DEAL = { ...DEALS[0], contact_name: "Ann Alpha" };

// The first whole-app render in a file pays for loading every screen and the first navigation, about
// 0.8 s that none of the tests is about. It's paid here, outside the 1 s a test gets.
beforeAll(async () => {
  fakeServer();
  renderApp("/deals");
  await screen.findByRole("link", { name: "Beta order" }, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  user = userEvent.setup({ delay: null });
});
afterEach(() => vi.unstubAllGlobals());

describe("DealsPage", () => {
  it("lists deals with links to each", async () => {
    fakeServer();
    renderApp("/deals");
    expect(await screen.findByRole("link", { name: "Alpha order" })).toHaveAttribute(
      "href",
      "/deals/101",
    );
    expect(screen.getByRole("link", { name: "Beta order" })).toBeInTheDocument();
  });

  it("opens the edit form from a row", async () => {
    fakeServer();
    renderApp("/deals");
    await rowAction("Beta order", "Edit");
    const dialog = await screen.findByRole("dialog", { name: "Edit deal" });
    expect(within(dialog).getByLabelText(/Name/)).toHaveValue("Beta order");
  });

  it("deletes a deal from its row", async () => {
    const requests = fakeServer({
      "GET /deals/201/delete-impact": IMPACT,
      ...losing("/deals", DEALS, 201),
    });
    renderApp("/deals");
    await rowAction("Beta order", "Delete");
    await confirmDeleteByKeyboard();
    await vi.waitFor(() =>
      expect(requests.some((r) => r.method === "DELETE" && r.path === "/deals/201")).toBe(true),
    );
    expect(await screen.findByText("Deal deleted")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("link", { name: "Alpha order" })).toHaveFocus());
  });

  it("shows the load error when the list can't be read", async () => {
    fakeServer({ "GET /deals": status(500, { error: { code: "x", message: "x", fields: {} } }) });
    renderApp("/deals");
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
  });
});

describe("DealPage", () => {
  it("shows the deal's figures, organization, main contact and next step", async () => {
    fakeServer({
      "GET /deals/101": {
        ...ALPHA_DEAL,
        next_follow_up: "2026-11-20",
        last_activity_on: "2026-10-01",
      },
      "GET /contacts": [
        {
          id: 11,
          name: "Ann Alpha",
          email: "ann@alpha.test",
          phone: "+90 555",
          job_title: null,
          status: "lead",
          organization_id: 1,
          organization_name: "Alpha Supply",
        },
      ],
    });
    renderApp("/deals/101");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Alpha order" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("deal-expected")).toHaveTextContent("100");
    // The timeline links to the contact too, so the details are looked at on their own.
    const details = screen.getByRole("region", { name: "Details" });
    expect(within(details).getByRole("link", { name: "Alpha Supply" })).toHaveAttribute(
      "href",
      "/organizations/1",
    );
    expect(within(details).getByRole("link", { name: "Ann Alpha" })).toHaveAttribute(
      "href",
      "/contacts/11",
    );
    expect(await screen.findByRole("link", { name: "ann@alpha.test" })).toHaveAttribute(
      "href",
      "mailto:ann@alpha.test",
    );
    expect(screen.getByRole("link", { name: "+90 555" })).toHaveAttribute("href", "tel:+90 555");
    expect(screen.getByTestId("deal-next-step")).toHaveTextContent(/quiet/i);
    expect(screen.getByText("Added by Ayşe Demir on 1 Nov 2026")).toBeInTheDocument();
  });

  it("leaves out the next step on a closed deal and says what's missing", async () => {
    fakeServer({
      "GET /deals/101": {
        ...ALPHA_DEAL,
        stage: "won",
        organization_id: null,
        organization_name: null,
        contact_id: null,
        is_late: true,
        created_by_name: null,
      },
    });
    renderApp("/deals/101");
    expect(await screen.findByText("No organization")).toBeInTheDocument();
    expect(screen.getByText("Added with the sample data on 1 Nov 2026")).toBeInTheDocument();
    expect(screen.getByText("No main contact")).toBeInTheDocument();
    expect(screen.queryByTestId("deal-next-step")).toBeNull();
  });

  it("moves the deal to the top of another stage", async () => {
    const requests = fakeServer({ "POST /deals/101/move": { deal: ALPHA_DEAL, columns: {} } });
    renderApp("/deals/101");
    await user.selectOptions(await screen.findByLabelText("Move to stage"), "qualified");
    expect(await screen.findByText("Moved to Qualified")).toBeInTheDocument();
    expect(requests.find((r) => r.method === "POST")?.body).toEqual({
      stage: "qualified",
      index: 0,
    });
  });

  it("keeps the stage select, and its focus, while a move saves, and sends one move", async () => {
    // jsdom doesn't move focus off a disabled select as Chrome does, so the test checks the select
    // is never disabled; deals.spec.ts sees the focus in Chrome.
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const requests = fakeServer({
      "POST /deals/101/move": async () => (await gate, { deal: ALPHA_DEAL, columns: {} }),
    });
    renderApp("/deals/101");
    const select = await screen.findByLabelText("Move to stage");
    select.focus();
    await user.selectOptions(select, "qualified");
    await waitFor(() => expect(select).toHaveAttribute("aria-disabled", "true"));
    expect(select).toBeEnabled();
    expect(select).toHaveFocus();
    await user.selectOptions(select, "proposal");
    release();
    expect(await screen.findByText("Moved to Qualified")).toBeInTheDocument();
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(1);
    expect(select).toHaveFocus();
    expect(select).not.toHaveAttribute("aria-disabled");
  });

  it("says so when the move fails", async () => {
    fakeServer({
      "POST /deals/101/move": status(409, {
        error: { code: "x", message: "Couldn't move the deal.", fields: {} },
      }),
    });
    renderApp("/deals/101");
    await user.selectOptions(await screen.findByLabelText("Move to stage"), "qualified");
    expect(await screen.findByText("Couldn't move the deal.")).toBeInTheDocument();
  });

  it("opens the edit form and the repeat-order form", async () => {
    fakeServer();
    renderApp("/deals/101");
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog", { name: "Edit deal" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Repeat order" }));
    expect(await screen.findByRole("dialog", { name: "New deal" })).toBeInTheDocument();
  });

  it("deletes the deal and goes back to the list", async () => {
    const requests = fakeServer({ "GET /deals/101/delete-impact": IMPACT });
    const router = renderApp("/deals/101");
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await confirmDeleteByKeyboard();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/deals"));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Deals" })).toHaveFocus(),
    );
    expect(requests.some((r) => r.method === "DELETE" && r.path === "/deals/101")).toBe(true);
    await screen.findByRole("link", { name: "Beta order" });
    expect(askedAfterDelete(requests, "/deals/101", "deal_id=101")).toEqual([]);
  });

  it("says the deal is gone when it doesn't exist", async () => {
    fakeServer();
    renderApp("/deals/999");
    expect(await screen.findByRole("link", { name: "Back to deals" })).toBeInTheDocument();
  });
});
