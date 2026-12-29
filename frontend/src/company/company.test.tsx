// The company gate, the setup screen and Company settings, against the fake backend.
import { focusManager } from "@tanstack/react-query";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent, { PointerEventsCheckLevel } from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import {
  COMPANY,
  confirmDeleteByKeyboard,
  DEALS,
  fakeServer,
  MEMBERS,
  renderApp,
  status,
  type FakeRequest,
  WARM_UP,
} from "../crm/testing";
import { applyLanguage } from "../i18n";

// The first whole-app render in a file pays for loading every screen, outside the 1 s a test gets.
beforeAll(async () => {
  fakeServer();
  renderApp("/nowhere");
  await screen.findByRole("heading", { level: 1 }, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

afterEach(() => {
  focusManager.setFocused(undefined);
  applyLanguage("en");
  vi.unstubAllGlobals();
});

const user = userEvent.setup({ delay: null, pointerEventsCheck: PointerEventsCheckLevel.Never });

const failure = (code: number, errorCode: string, message: string, fields = {}) =>
  status(code, { error: { code: errorCode, message, fields } });
const NO_COMPANY = failure(403, "no_company", "Set up your company to continue.");

/** GET /company as the server answers it: no company until `company` is set. */
function companyServer(first: typeof COMPANY | null = null) {
  const state = { company: first };
  return { state, reply: () => ({ company: state.company }) };
}

const calls = (requests: FakeRequest[], key: string) =>
  requests.filter((r) => `${r.method} ${r.path}` === key);

const nameBox = () => screen.findByLabelText(/^Company name/);
const createButton = () => screen.getByRole("button", { name: /Create company|Creating…/ });

describe("the company gate", () => {
  it("shows the setup screen at any address to someone in no company, and asks for none of its data", async () => {
    const requests = fakeServer({ "GET /company": { company: null } });
    renderApp("/deals");
    expect(await screen.findByRole("heading", { name: "Set up your company" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).toBeNull();
    const name = await nameBox();
    await waitFor(() => expect(name).toHaveFocus());
    expect(requests.map((r) => r.path)).not.toContain("/deals");
    expect(
      screen.getByText(
        "If your company already uses Ordo, ask a teammate to add your email in Company settings.",
      ),
    ).toBeInTheDocument();
  });

  it("shows nothing of the app until the company is known", async () => {
    let answer: (value: unknown) => void = () => {};
    const requests = fakeServer({
      "GET /company": new Promise((resolve) => {
        answer = resolve;
      }),
    });
    renderApp("/deals");
    await waitFor(() => expect(calls(requests, "GET /company")).toHaveLength(1));
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.queryByRole("navigation")).toBeNull();

    await act(async () => answer({ company: COMPANY }));
    expect(await screen.findByTestId("company-name")).toHaveTextContent(COMPANY.name);
  });

  it("says the server can't be reached when the company can't load", async () => {
    fakeServer({ "GET /company": status(502) });
    renderApp("/deals");
    expect(await screen.findByText(/Ordo can't reach its server/)).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("shows the company's name in the top bar, whole in its tooltip", async () => {
    fakeServer();
    renderApp("/deals");
    const name = await screen.findByTestId("company-name");
    expect(name).toHaveTextContent("Ordo Sample Wholesale");
    expect(name).toHaveAttribute("title", "Ordo Sample Wholesale");
    expect(within(screen.getByTestId("top-bar-right")).getByTestId("company-name")).toBe(name);
  });
});

describe("setting up a company", () => {
  it("asks for a name and sends nothing without one", async () => {
    const requests = fakeServer({ "GET /company": { company: null } });
    renderApp("/");
    await nameBox();
    await user.click(createButton());
    expect(await screen.findByText("Enter a name")).toBeInTheDocument();
    expect(calls(requests, "POST /company")).toHaveLength(0);
  });

  it("creates the company and opens the dashboard, with focus on its heading", async () => {
    const server = companyServer();
    const requests = fakeServer({
      "GET /company": server.reply,
      "POST /company": ({ body }: FakeRequest) => {
        server.state.company = { ...COMPANY, id: 2, name: (body as { name: string }).name };
        return server.state.company;
      },
    });
    const router = renderApp("/deals");
    await user.type(await nameBox(), "Kuzey Tekstil");
    await user.click(createButton());

    expect(await screen.findByTestId("company-name")).toHaveTextContent("Kuzey Tekstil");
    expect(router.state.location.pathname).toBe("/");
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toHaveFocus(),
    );
    expect(calls(requests, "POST /company").map((r) => r.body)).toEqual([
      {
        name: "Kuzey Tekstil",
        address: "",
        tax_office: "",
        tax_number: "",
        phone: "",
        email: "",
        website: "",
      },
    ]);
  });

  it("sends one request however often Create company is pressed", async () => {
    let answer: (value: unknown) => void = () => {};
    const requests = fakeServer({
      "GET /company": { company: null },
      "POST /company": new Promise((resolve) => {
        answer = resolve;
      }),
    });
    renderApp("/");
    await user.type(await nameBox(), "Kuzey Tekstil");
    await user.click(createButton());
    expect(await screen.findByRole("button", { name: "Creating…" })).toBeInTheDocument();
    await user.click(createButton());
    await user.click(createButton());
    expect(calls(requests, "POST /company")).toHaveLength(1);
    await act(async () => answer(failure(409, "conflict", "You already belong to a company.")));
  });

  it("opens the company a teammate added this person to while the screen was open", async () => {
    const server = companyServer();
    fakeServer({
      "GET /company": server.reply,
      "POST /company": () => {
        server.state.company = COMPANY;
        return failure(409, "conflict", "You already belong to a company.");
      },
    });
    renderApp("/");
    await user.type(await nameBox(), "Kuzey Tekstil");
    await user.click(createButton());
    expect(await screen.findByTestId("company-name")).toHaveTextContent(COMPANY.name);
  });

  it("is in Turkish when the browser's saved language is", async () => {
    applyLanguage("tr");
    fakeServer({ "GET /company": { company: null } });
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Şirketinizi kurun" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Şirket oluştur" })).toBeInTheDocument();
  });
});

describe("Company settings", () => {
  it("opens from the user menu", async () => {
    fakeServer();
    const router = renderApp("/");
    await user.click(await screen.findByRole("button", { name: "Account menu" }));
    await user.click(await screen.findByRole("menuitem", { name: "Company settings" }));
    expect(await screen.findByRole("heading", { name: "Company settings" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/settings/company");
  });

  it("shows the profile, Not set for what's empty, and the members, with no Remove on yourself", async () => {
    fakeServer({
      "GET /company": {
        company: { ...COMPANY, tax_number: "1234567890", website: "https://www.ordo.example" },
      },
      "GET /company/members": [
        ...MEMBERS,
        { id: 3, email: "lale@ordo.local", name: null, joined: false, is_you: false },
      ],
    });
    renderApp("/settings/company");
    await screen.findByRole("heading", { name: "Company settings" });
    expect(await screen.findByText("1234567890")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ordo.example" })).toHaveAttribute(
      "href",
      "https://www.ordo.example",
    );
    expect(screen.getAllByText("Not set")).toHaveLength(4);

    const members = within(screen.getByRole("region", { name: "Members" }));
    const rows = members.getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Ayşe Demirayse@ordo.localYou",
      "sam@ordo.localRemove",
      "lale@ordo.localNot signed in yetRemove",
    ]);
    expect(within(rows[0]).queryByRole("button")).toBeNull();
    expect(members.getAllByRole("button", { name: /^Remove / })).toHaveLength(2);
  });

  it("saves the profile, and the top bar shows the new name", async () => {
    const server = companyServer(COMPANY);
    const requests = fakeServer({
      "GET /company": server.reply,
      "PUT /company": ({ body }: FakeRequest) => {
        server.state.company = { ...COMPANY, ...(body as object) };
        return server.state.company;
      },
    });
    renderApp("/settings/company");
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit company" });
    const name = within(dialog).getByLabelText(/^Name/);
    await user.clear(name);
    await user.type(name, "Ordo Toptan");
    await user.type(within(dialog).getByLabelText(/^Tax number/), "12345");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText("Enter 10 digits, or 11 for a sole trader"),
    ).toBeInTheDocument();
    expect(calls(requests, "PUT /company")).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/^Tax number/), "67890");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Company settings saved")).toBeInTheDocument();
    expect(screen.getByTestId("company-name")).toHaveTextContent("Ordo Toptan");
    expect(calls(requests, "PUT /company")[0].body).toMatchObject({
      name: "Ordo Toptan",
      tax_number: "1234567890",
    });
  });

  it("adds a member", async () => {
    const requests = fakeServer({
      "POST /company/members": { id: 4, email: "new@ordo.example", name: null, joined: false },
    });
    renderApp("/settings/company");
    await user.click(await screen.findByRole("button", { name: "Add member" }));
    const dialog = await screen.findByRole("dialog", { name: "Add member" });
    await user.type(within(dialog).getByLabelText(/^Email/), "new@ordo.example");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Member added")).toBeInTheDocument();
    expect(calls(requests, "POST /company/members")[0].body).toEqual({
      email: "new@ordo.example",
    });
    await waitFor(() => expect(calls(requests, "GET /company/members").length).toBeGreaterThan(1));
  });

  it("shows the server's answer on the email field when the person is in a company already", async () => {
    const taken = "This person already belongs to a company";
    fakeServer({ "POST /company/members": failure(409, "conflict", taken, { email: taken }) });
    renderApp("/settings/company");
    await user.click(await screen.findByRole("button", { name: "Add member" }));
    const dialog = await screen.findByRole("dialog", { name: "Add member" });
    const email = within(dialog).getByLabelText(/^Email/);
    await user.type(email, "sam@ordo.local");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText(taken)).toBeInTheDocument();
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveValue("sam@ordo.local");
  });

  it("removes a member after asking", async () => {
    const requests = fakeServer();
    renderApp("/settings/company");
    await user.click(await screen.findByRole("button", { name: "Remove sam@ordo.local" }));
    const ask = await screen.findByRole("alertdialog", { name: "Remove sam@ordo.local?" });
    expect(ask).toHaveTextContent("They'll no longer see this company's data.");
    await user.click(within(ask).getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Member removed")).toBeInTheDocument();
    expect(calls(requests, "DELETE /company/members/2")).toHaveLength(1);
  });
});

describe("focus after removing a member", () => {
  it("goes to the next member's Remove, then to the Members heading when only you are left", async () => {
    let members = [
      ...MEMBERS,
      { id: 3, email: "lale@ordo.local", name: null, joined: false, is_you: false },
    ];
    fakeServer({
      "GET /company/members": () => members,
      "DELETE /company/members/2": () => {
        members = members.filter((m) => m.id !== 2);
        return {};
      },
      "DELETE /company/members/3": () => {
        members = members.filter((m) => m.id !== 3);
        return {};
      },
    });
    renderApp("/settings/company");

    (await screen.findByRole("button", { name: "Remove sam@ordo.local" })).focus();
    await user.keyboard("{Enter}");
    await confirmDeleteByKeyboard("Remove");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove lale@ordo.local" })).toHaveFocus(),
    );

    await user.keyboard("{Enter}");
    expect(
      await screen.findByRole("alertdialog", { name: "Remove lale@ordo.local?" }),
    ).toBeInTheDocument();
    await confirmDeleteByKeyboard("Remove");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Members" })).toHaveFocus());
  });
});

describe("a member removed while signed in", () => {
  it("sees the setup screen with nothing of the company left, and the app asks for nothing more", async () => {
    let removed = false;
    const requests = fakeServer({
      "GET /company": () => ({ company: removed ? null : COMPANY }),
      "GET /deals": () => (removed ? NO_COMPANY : DEALS),
      "GET /organizations": () => (removed ? NO_COMPANY : []),
    });
    const router = renderApp("/deals");
    expect(await screen.findByText("Alpha order")).toBeInTheDocument();

    // Only the next request after the removal tells: the company isn't asked for again.
    removed = true;
    const companyAsks = calls(requests, "GET /company").length;
    await act(() => router.navigate("/organizations"));
    expect(await screen.findByRole("heading", { name: "Set up your company" })).toBeInTheDocument();
    expect(calls(requests, "GET /company")).toHaveLength(companyAsks);
    expect(screen.queryByText("Alpha order")).toBeNull();
    expect(screen.queryByTestId("company-name")).toBeNull();

    const asked = requests.length;
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(requests.slice(asked).map((r) => r.path)).not.toContain("/deals");
    expect(requests.slice(asked).map((r) => r.path)).not.toContain("/organizations");
  });

  it("drops what it had loaded when the company check is the first to say so", async () => {
    let state: "member" | "removed" | "own" = "member";
    const own = { ...COMPANY, id: 2, name: "Kuzey Tekstil" };
    const pending = new Promise(() => {});
    fakeServer({
      "GET /company": () => ({
        company: state === "member" ? COMPANY : state === "own" ? own : null,
      }),
      // Asked again on coming back to the tab, it answers only after /company has.
      "GET /deals": () => (state === "member" ? DEALS : pending),
      "POST /company": () => {
        state = "own";
        return own;
      },
    });
    const router = renderApp("/deals");
    expect(await screen.findByText("Alpha order")).toBeInTheDocument();

    state = "removed";
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await user.type(await nameBox(), "Kuzey Tekstil");
    await user.click(createButton());
    expect(await screen.findByTestId("company-name")).toHaveTextContent("Kuzey Tekstil");

    await act(() => router.navigate("/deals"));
    expect(screen.queryByText("Alpha order")).toBeNull();
  });

  it("drops what it had loaded when the company check names another company", async () => {
    let other = false;
    const pending = new Promise(() => {});
    fakeServer({
      "GET /company": () => ({
        company: other ? { ...COMPANY, id: 2, name: "Kuzey Tekstil" } : COMPANY,
      }),
      "GET /deals": () => (other ? pending : DEALS),
    });
    renderApp("/deals");
    expect(await screen.findByText("Alpha order")).toBeInTheDocument();

    other = true;
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(await screen.findByTestId("company-name")).toHaveTextContent("Kuzey Tekstil");
    await waitFor(() => expect(screen.queryByText("Alpha order")).toBeNull());
  });
});

describe("focus after removing a member, when the list is drawn before the dialog closes", () => {
  // The members answer at once and the company a moment later, so the page draws the new list
  // while the dialog is still open. The next member is the one after the removed one in the old list.
  it.each([
    { remove: "lale@ordo.local", next: "zed@ordo.local" },
    { remove: "zed@ordo.local", next: "lale@ordo.local" },
  ])("removing $remove focuses $next's Remove", async ({ remove, next }) => {
    let members = [
      ...MEMBERS,
      { id: 3, email: "lale@ordo.local", name: null, joined: false, is_you: false },
      { id: 4, email: "zed@ordo.local", name: null, joined: false, is_you: false },
    ];
    let removed = false;
    const gone = members.find((m) => m.email === remove)!;
    fakeServer({
      "GET /company/members": () => members,
      "GET /company": () =>
        removed
          ? new Promise((resolve) => setTimeout(() => resolve({ company: COMPANY }), 150))
          : { company: COMPANY },
      [`DELETE /company/members/${gone.id}`]: () => {
        members = members.filter((m) => m.id !== gone.id);
        removed = true;
        return {};
      },
    });
    renderApp("/settings/company");

    (await screen.findByRole("button", { name: `Remove ${remove}` })).focus();
    await userEvent.keyboard("{Enter}");
    await confirmDeleteByKeyboard("Remove");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: `Remove ${next}` })).toHaveFocus(),
    );
  });
});
