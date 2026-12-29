import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../../auth";
import {
  askedAfterDelete,
  confirmDeleteByKeyboard,
  CONTACTS,
  fakeServer,
  listShown,
  losing,
  renderApp,
  rowAction,
  status,
  WARM_UP,
} from "../testing";

const IMPACT = { deals: 1, activities: 2, activities_on_deals: 1, activities_dashboard_only: 0 };

// The first whole-app render in a file pays for loading every screen and the first navigation, about
// 0.8 s that none of the tests is about. It's paid here, outside the 1 s a test gets.
beforeAll(async () => {
  fakeServer();
  renderApp("/contacts");
  await screen.findByRole("link", { name: "Ann Alpha" }, WARM_UP);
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

describe("ContactsPage", () => {
  it("keeps the status and the search when both change before the page redraws", async () => {
    fakeServer();
    const router = renderApp("/contacts");
    await screen.findByRole("link", { name: "Ann Alpha" });
    // One act: no render between the two changes, as on a busy machine.
    act(() => {
      fireEvent.click(screen.getByRole("radio", { name: /Customer/ }));
      fireEvent.change(screen.getByRole("searchbox", { name: "Search contacts" }), {
        target: { value: "ann" },
      });
    });
    await waitFor(() => expect(router.state.location.search).toBe("?status=customer&q=ann"));
  });

  it("lists contacts and filters them by status, keeping the filter in the address", async () => {
    fakeServer({
      "GET /contacts": [
        {
          id: 11,
          name: "Ann Alpha",
          email: null,
          phone: null,
          job_title: null,
          status: "lead",
          organization_id: 1,
          organization_name: "Alpha Supply",
        },
        {
          id: 12,
          name: "Cara Customer",
          email: "cara@x.test",
          phone: null,
          job_title: null,
          status: "customer",
          organization_id: null,
          organization_name: null,
        },
      ],
    });
    const router = renderApp("/contacts");
    expect(await screen.findByRole("link", { name: "Ann Alpha" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cara Customer" })).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: /Customer/ }));
    expect(router.state.location.search).toBe("?status=customer");
    expect(screen.queryByRole("link", { name: "Ann Alpha" })).toBeNull();

    await user.click(screen.getByRole("radio", { name: /All/ }));
    expect(router.state.location.search).toBe("");
    expect(screen.getByRole("link", { name: "Ann Alpha" })).toBeInTheDocument();
  });

  it("adds a contact through the form", async () => {
    const requests = fakeServer({ "POST /contacts": { id: 40, name: "New Person" } });
    renderApp("/contacts");
    await user.click(await screen.findByRole("button", { name: "New contact" }));
    const dialog = await screen.findByRole("dialog", { name: "New contact" });
    await user.type(within(dialog).getByLabelText(/Name/), "New Person");
    await user.type(within(dialog).getByLabelText("Email"), "new@person.test");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === "POST")?.body).toMatchObject({
        name: "New Person",
        email: "new@person.test",
      }),
    );
  });

  it("edits a contact from its row", async () => {
    const requests = fakeServer({ "PUT /contacts/31": { id: 31 } });
    renderApp("/contacts");
    await rowAction("Lone Wolf", "Edit");
    const dialog = await screen.findByRole("dialog", { name: "Edit contact" });
    expect(within(dialog).getByLabelText(/Name/)).toHaveValue("Lone Wolf");
    await user.type(within(dialog).getByLabelText("Job title"), "Owner");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === "PUT")?.body).toMatchObject({ job_title: "Owner" }),
    );
  });

  it("deletes a contact from its row after showing what goes with it", async () => {
    const requests = fakeServer({
      "GET /contacts/12/delete-impact": IMPACT,
      ...losing("/contacts", CONTACTS, 12),
    });
    renderApp("/contacts");
    await rowAction("Andy Alpha", "Delete");
    await confirmDeleteByKeyboard();
    await vi.waitFor(() =>
      expect(requests.some((r) => r.method === "DELETE" && r.path === "/contacts/12")).toBe(true),
    );
    expect(await screen.findByText("Contact deleted")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("link", { name: "Ann Alpha" })).toHaveFocus());
  });

  it("shows the load error when the list can't be read", async () => {
    fakeServer({
      "GET /contacts": status(500, { error: { code: "x", message: "x", fields: {} } }),
    });
    renderApp("/contacts");
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
  });
});

describe("ContactPage", () => {
  it("shows the contact with links to write or call, and their deals", async () => {
    fakeServer({
      "GET /contacts/11": {
        id: 11,
        name: "Ann Alpha",
        email: "ann@alpha.test",
        phone: "+90 555 0000",
        job_title: "Buyer",
        status: "lead",
        organization_id: 1,
        organization_name: "Alpha Supply",
        created_at: "2026-11-03T11:00:00",
        created_by_name: "Ayşe Demir",
        deals: [
          {
            id: 101,
            name: "Alpha order",
            stage: "new",
            value_cents: 100000,
            close_date: "2026-10-01",
            is_late: true,
          },
        ],
      },
    });
    renderApp("/contacts/11");
    expect(await screen.findByRole("heading", { level: 1, name: "Ann Alpha" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ann@alpha.test" })).toHaveAttribute(
      "href",
      "mailto:ann@alpha.test",
    );
    expect(screen.getByRole("link", { name: "+90 555 0000" })).toHaveAttribute(
      "href",
      "tel:+90 555 0000",
    );
    expect(screen.getByRole("link", { name: "Alpha Supply" })).toHaveAttribute(
      "href",
      "/organizations/1",
    );
    // The timeline below links to the deal too, so the deals section is looked at on its own.
    const deals = screen.getByRole("region", { name: "Deals as main contact" });
    expect(within(deals).getByRole("link", { name: "Alpha order" })).toHaveAttribute(
      "href",
      "/deals/101",
    );
    expect(screen.getByText("Added by Ayşe Demir on 3 Nov 2026")).toBeInTheDocument();
  });

  it("says what's missing on a bare contact", async () => {
    fakeServer({
      "GET /contacts/31": {
        id: 31,
        name: "Lone Wolf",
        email: null,
        phone: null,
        job_title: null,
        status: "lead",
        organization_id: null,
        organization_name: null,
        created_at: "2026-11-03T11:00:00",
        created_by_name: null,
        deals: [],
      },
    });
    renderApp("/contacts/31");
    expect(await screen.findByText("No email")).toBeInTheDocument();
    expect(screen.getByText("Added with the sample data on 3 Nov 2026")).toBeInTheDocument();
    expect(screen.getByText("No phone")).toBeInTheDocument();
    expect(screen.getByText("No job title")).toBeInTheDocument();
    expect(screen.getByText("No organization")).toBeInTheDocument();
    expect(screen.getByText("Not the main contact on any deal yet.")).toBeInTheDocument();
  });

  it("opens the edit form", async () => {
    fakeServer();
    renderApp("/contacts/11");
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog", { name: "Edit contact" })).toBeInTheDocument();
  });

  it("deletes the contact and goes back to the list", async () => {
    const requests = fakeServer({ "GET /contacts/11/delete-impact": IMPACT });
    const router = renderApp("/contacts/11");
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await confirmDeleteByKeyboard();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/contacts"));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Contacts" })).toHaveFocus(),
    );
    expect(requests.some((r) => r.method === "DELETE" && r.path === "/contacts/11")).toBe(true);
    await listShown();
    expect(askedAfterDelete(requests, "/contacts/11", "contact_id=11")).toEqual([]);
  });

  it("says the contact is gone when it doesn't exist", async () => {
    fakeServer();
    renderApp("/contacts/99");
    expect(await screen.findByRole("link", { name: "Back to contacts" })).toBeInTheDocument();
  });
});
