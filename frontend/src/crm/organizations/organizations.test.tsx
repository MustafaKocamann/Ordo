import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../../auth";
import {
  askedAfterDelete,
  confirmDeleteByKeyboard,
  fakeServer,
  listShown,
  losing,
  ORGS,
  renderApp,
  REPLIES,
  rowAction,
  status,
  WARM_UP,
} from "../testing";

const ALPHA = REPLIES["GET /organizations/1"] as Record<string, unknown>;

// The first whole-app render in a file pays for loading every screen and the first navigation, about
// 0.8 s that none of the tests is about. It's paid here, outside the 1 s a test gets.
beforeAll(async () => {
  fakeServer();
  renderApp("/organizations");
  await screen.findByRole("link", { name: "Alpha Supply" }, WARM_UP);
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

describe("OrganizationsPage", () => {
  it("lists organizations with links to each", async () => {
    fakeServer();
    renderApp("/organizations");
    expect(await screen.findByRole("link", { name: "Alpha Supply" })).toHaveAttribute(
      "href",
      "/organizations/1",
    );
    expect(screen.getByRole("link", { name: "Beta Foods" })).toBeInTheDocument();
  });

  it("adds an organization through the form", async () => {
    const requests = fakeServer({ "POST /organizations": { id: 3 } });
    renderApp("/organizations");
    await user.click(await screen.findByRole("button", { name: "New organization" }));
    const dialog = await screen.findByRole("dialog", { name: "New organization" });
    await user.type(within(dialog).getByLabelText(/Name/), "Gamma Goods");
    await user.type(within(dialog).getByLabelText("Website"), "gamma.com");
    await user.type(within(dialog).getByLabelText("Notes"), "Met at the fair");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === "POST")?.body).toMatchObject({
        name: "Gamma Goods",
        website: "gamma.com",
        notes: "Met at the fair",
      }),
    );
  });

  it("edits an organization from its row, starting from its saved details", async () => {
    const requests = fakeServer({ "PUT /organizations/1": { id: 1 } });
    renderApp("/organizations");
    await rowAction("Alpha Supply", "Edit");
    const dialog = await screen.findByRole("dialog", { name: "Edit organization" });
    expect(within(dialog).getByLabelText("Notes")).toHaveValue("Pays on time");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(requests.some((r) => r.method === "PUT")).toBe(true));
  });

  it("deletes an organization from its row", async () => {
    const requests = fakeServer({
      "GET /organizations/2/delete-impact": { contacts: 1, deals: 1 },
      ...losing("/organizations", ORGS, 2),
    });
    renderApp("/organizations");
    await rowAction("Beta Foods", "Delete");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("1 contact");
    await confirmDeleteByKeyboard();
    await vi.waitFor(() =>
      expect(requests.some((r) => r.method === "DELETE" && r.path === "/organizations/2")).toBe(
        true,
      ),
    );
    await waitFor(() => expect(screen.getByRole("link", { name: "Alpha Supply" })).toHaveFocus());
  });

  it("tells the user when the delete check fails", async () => {
    fakeServer();
    renderApp("/organizations");
    await rowAction("Beta Foods", "Delete");
    expect(await screen.findByText("Not found")).toBeInTheDocument();
  });

  it("shows the load error when the list can't be read", async () => {
    fakeServer({
      "GET /organizations": status(500, { error: { code: "x", message: "x", fields: {} } }),
    });
    renderApp("/organizations");
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
  });
});

describe("OrganizationPage", () => {
  it("shows the organization's details, contacts and deals", async () => {
    fakeServer({
      "GET /organizations/1": {
        ...ALPHA,
        website: "https://alpha.test",
        industry: "Food",
        deals: [
          {
            id: 101,
            name: "Alpha order",
            stage: "new",
            value_cents: 100000,
            close_date: "2026-12-01",
            is_late: false,
          },
        ],
      },
    });
    renderApp("/organizations/1");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Alpha Supply" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "alpha.test" })).toHaveAttribute(
      "href",
      "https://alpha.test",
    );
    expect(screen.getByText("Food")).toBeInTheDocument();
    expect(screen.getByText("Pays on time")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ann Alpha" })).toHaveAttribute("href", "/contacts/11");
    expect(screen.getByRole("link", { name: "Alpha order" })).toHaveAttribute("href", "/deals/101");
    expect(screen.getByText("Added by Ayşe Demir on 2 Nov 2026")).toBeInTheDocument();
  });

  it("says what's missing on a bare organization", async () => {
    fakeServer({
      "GET /organizations/1": {
        ...ALPHA,
        notes: null,
        contacts: [],
        deals: [],
        created_by_name: null,
      },
    });
    renderApp("/organizations/1");
    expect(await screen.findByText("No website")).toBeInTheDocument();
    expect(screen.getByText("Added with the sample data on 2 Nov 2026")).toBeInTheDocument();
    expect(screen.getByText("No industry")).toBeInTheDocument();
    expect(screen.getByText("No notes")).toBeInTheDocument();
    expect(screen.getByText("No contacts at this organization yet.")).toBeInTheDocument();
    expect(screen.getByText("No deals with this organization yet.")).toBeInTheDocument();
  });

  it("adds a contact already linked to the organization", async () => {
    fakeServer();
    renderApp("/organizations/1");
    await user.click(await screen.findByRole("button", { name: "New contact" }));
    const dialog = await screen.findByRole("dialog", { name: "New contact" });
    expect(within(dialog).getByRole("combobox", { name: "Organization" })).toHaveValue(
      "Alpha Supply",
    );
  });

  it("opens the edit form", async () => {
    fakeServer();
    renderApp("/organizations/1");
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog", { name: "Edit organization" })).toBeInTheDocument();
  });

  it("deletes the organization and goes back to the list", async () => {
    const requests = fakeServer({
      "GET /organizations/1/delete-impact": { contacts: 0, deals: 0 },
    });
    const router = renderApp("/organizations/1");
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await confirmDeleteByKeyboard();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/organizations"));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Organizations" })).toHaveFocus(),
    );
    expect(requests.some((r) => r.method === "DELETE" && r.path === "/organizations/1")).toBe(true);
    await listShown();
    expect(askedAfterDelete(requests, "/organizations/1")).toEqual([]);
  });

  it("opened from the list and deleted, is gone from the list it goes back to", async () => {
    // The list was loaded before, so only leaveDeleted's reload can drop the row (Codex's finding 2).
    const requests = fakeServer({
      ...losing("/organizations", ORGS, 1),
      "GET /organizations/1/delete-impact": { contacts: 0, deals: 0 },
    });
    const router = renderApp("/organizations", { staleTime: 5_000 });
    await user.click(await screen.findByRole("link", { name: "Alpha Supply" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await confirmDeleteByKeyboard();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/organizations"));
    await screen.findByRole("link", { name: "Beta Foods" });
    await waitFor(() => expect(screen.queryByRole("link", { name: "Alpha Supply" })).toBeNull());
    const deleted = requests.findIndex((r) => r.method === "DELETE");
    expect(
      requests.slice(deleted + 1).some((r) => r.method === "GET" && r.path === "/organizations"),
    ).toBe(true);
  });

  it("says the organization is gone when it doesn't exist", async () => {
    fakeServer();
    renderApp("/organizations/99");
    expect(await screen.findByRole("link", { name: "Back to organizations" })).toBeInTheDocument();
  });
});
