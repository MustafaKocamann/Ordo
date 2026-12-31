import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { focusManager } from "@tanstack/react-query";
import { DASHBOARD, fakeServer, renderApp, REPLIES, status, WARM_UP } from "../crm/testing";
import { stopAuth } from "../auth";
import { applyLanguage } from "../i18n";
import { setThemeChoice } from "../theme";

// The sidebar tests render the not-found page, which loads no data, so each takes only the
// layout's own work. The first test is the one that needs a real screen to navigate away from.
//
// The first whole-app render in a file pays for loading every screen's code and the first
// navigation, about 0.8 s that none of the tests is about. It's paid here, outside the 1 s a test
// gets, so every test measures only its own work.
beforeAll(async () => {
  fakeServer();
  renderApp("/contacts");
  await userEvent.click(await screen.findByRole("link", { name: "Organizations" }, WARM_UP));
  await screen.findByRole("heading", { level: 1, name: "Organizations" }, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  applyLanguage("en");
  setThemeChoice("light");
  localStorage.clear();
});

describe("AppLayout", () => {
  it("labels the notifications region in the interface's language", async () => {
    fakeServer();
    renderApp("/contacts");
    expect(await screen.findByRole("region", { name: /^Notifications/ })).toBeInTheDocument();
    cleanup();
    applyLanguage("tr");
    fakeServer();
    renderApp("/contacts");
    expect(await screen.findByRole("region", { name: /^Bildirimler/ })).toBeInTheDocument();
  });

  it("marks the current section", async () => {
    fakeServer();
    renderApp("/contacts");
    const nav = await screen.findByRole("navigation", { name: "Sections" });
    expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent("Contacts");
  });

  it("lists Accounting after Invoices and opens its first report", async () => {
    fakeServer();
    renderApp("/nowhere");
    const nav = await screen.findByRole("navigation", { name: "Sections" });
    const names = within(nav)
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(names.indexOf("Accounting")).toBe(names.indexOf("Invoices") + 1);
    await userEvent.click(within(nav).getByRole("link", { name: "Accounting" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Profit and loss" }),
    ).toBeInTheDocument();
  });

  it("moves focus to the new page's heading after a route change", async () => {
    fakeServer();
    renderApp("/nowhere");
    await userEvent.click(await screen.findByRole("link", { name: "Organizations" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Organizations" });
    await vi.waitFor(() => expect(heading).toHaveFocus());
    const nav = screen.getByRole("navigation", { name: "Sections" });
    expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent("Organizations");
  });

  it("moves focus to the heading of a page whose data takes seconds to come", async () => {
    let answer: (deal: unknown) => void = () => {};
    fakeServer({ "GET /deals/101": new Promise((resolve) => (answer = resolve)) });
    const router = renderApp("/nowhere");
    await screen.findByRole("heading", { level: 1, name: "Page not found" });
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    await act(() => router.navigate("/deals/101"));
    await act(async () => vi.advanceTimersByTime(3000));

    await act(async () => answer(REPLIES["GET /deals/101"]));
    const heading = await screen.findByRole("heading", { level: 1, name: "Alpha order" });
    await vi.waitFor(() => expect(heading).toHaveFocus());
  });

  it("leaves focus where the person moved it while the page was loading", async () => {
    let answer: (deal: unknown) => void = () => {};
    fakeServer({ "GET /deals/101": new Promise((resolve) => (answer = resolve)) });
    const router = renderApp("/nowhere");
    await screen.findByRole("heading", { level: 1, name: "Page not found" });
    await act(() => router.navigate("/deals/101"));
    const search = screen.getByRole("combobox", { name: /Search organizations/ });
    act(() => search.focus());

    await act(async () => answer(REPLIES["GET /deals/101"]));
    await screen.findByRole("heading", { level: 1, name: "Alpha order" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(search).toHaveFocus();
  });

  describe("when only the query changes", () => {
    /** A control on the page that holds the focus, as a link like "Show every entry" does. */
    function focusAControlOnThePage() {
      const control = document.createElement("a");
      control.href = "#";
      control.textContent = "A link that goes with the click";
      document.getElementById("main")!.append(control);
      control.focus();
      expect(control).toHaveFocus();
      return control;
    }

    it("moves focus to the heading when the focused control has gone", async () => {
      fakeServer();
      const router = renderApp("/nowhere");
      const heading = await screen.findByRole("heading", { level: 1, name: "Page not found" });
      focusAControlOnThePage().remove();
      expect(document.body).toHaveFocus();

      await act(() => router.navigate("/nowhere?filter=none"));
      await vi.waitFor(() => expect(heading).toHaveFocus());
    });

    it("leaves focus on a control that is still there", async () => {
      fakeServer();
      const router = renderApp("/nowhere");
      await screen.findByRole("heading", { level: 1, name: "Page not found" });
      const control = focusAControlOnThePage();

      await act(() => router.navigate("/nowhere?filter=none"));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(control).toHaveFocus();
    });

    it("moves nothing when the query stays the same", async () => {
      fakeServer();
      const router = renderApp("/nowhere?filter=none");
      await screen.findByRole("heading", { level: 1, name: "Page not found" });
      expect(document.body).toHaveFocus();

      await act(() => router.navigate("/nowhere?filter=none"));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(document.body).toHaveFocus();
    });
  });

  it("has a top bar at the top of the page with a slot on the left and one on the right", async () => {
    fakeServer();
    renderApp("/nowhere");
    const bar = await screen.findByTestId("top-bar");
    const main = document.querySelector("main");
    expect(main?.firstElementChild).toBe(bar);
    expect(bar).toHaveClass("h-16");
    expect(bar.className).not.toMatch(/border|shadow|bg-/);
    const left = within(bar).getByTestId("top-bar-left");
    const right = within(bar).getByTestId("top-bar-right");
    expect(left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar.children).toHaveLength(2);
  });

  it("holds the search box on the left of the top bar and the account menu on the right", async () => {
    fakeServer();
    renderApp("/nowhere");
    const left = await screen.findByTestId("top-bar-left");
    expect(
      within(left).getByRole("combobox", { name: "Search organizations, contacts and deals" }),
    ).toBeInTheDocument();
    const right = screen.getByTestId("top-bar-right");
    expect(await within(right).findByRole("button", { name: "Account menu" })).toBeInTheDocument();
  });

  it("goes skip link, sidebar, search, Copilot, account menu, then the page with Tab", async () => {
    fakeServer();
    renderApp("/nowhere");
    await screen.findByRole("heading", { level: 1, name: "Page not found" });
    const sidebar = screen.getByRole("complementary");
    const search = screen.getByRole("combobox", {
      name: "Search organizations, contacts and deals",
    });
    const menu = await screen.findByRole("button", { name: "Account menu" });
    const copilot = screen.getByRole("button", { name: "Copilot" });
    const pageLink = screen.getByRole("link", { name: "Go to the dashboard" });
    document.body.focus();
    const stops: Element[] = [];
    for (let i = 0; i < 20 && document.activeElement !== pageLink; i++) {
      await userEvent.tab();
      stops.push(document.activeElement!);
    }
    expect(stops[0]).toHaveTextContent("Skip to content");
    const at = (el: Element) => stops.indexOf(el);
    const lastInSidebar = Math.max(...stops.map((el, i) => (sidebar.contains(el) ? i : -1)));
    expect(lastInSidebar).toBeGreaterThan(0);
    expect(at(search)).toBe(lastInSidebar + 1);
    expect(at(copilot)).toBe(at(search) + 1);
    expect(at(menu)).toBe(at(copilot) + 1);
    expect(at(pageLink)).toBe(at(menu) + 1);
  });

  it("keeps the top bar on the pipeline, and the pipeline page still doesn't scroll", async () => {
    fakeServer();
    renderApp("/pipeline");
    const bar = await screen.findByTestId("top-bar");
    expect(bar).toHaveClass("shrink-0");
    expect(document.querySelector("main")).toHaveClass("h-screen", "flex", "flex-col");
  });

  it("has no sample-data note and no Theme switch in the sidebar, and keeps the Language switch", async () => {
    fakeServer();
    renderApp("/nowhere");
    const sidebar = (await screen.findByRole("navigation", { name: "Sections" })).closest("aside");
    expect(screen.queryByText("npm run seed")).not.toBeInTheDocument();
    expect(screen.queryByText(/Sample data/)).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Theme" })).not.toBeInTheDocument();
    expect(within(sidebar as HTMLElement).queryByText("Theme")).not.toBeInTheDocument();
    expect(
      within(sidebar as HTMLElement).getByRole("radiogroup", { name: "Language" }),
    ).toBeInTheDocument();
  });

  it("says the server can't be reached, and asks again on Try again", async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetch);
    renderApp("/nowhere");
    expect(await screen.findByText(/Ordo can't reach its server/)).toBeInTheDocument();
    const before = fetch.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThan(before));
  });

  it("keeps the page and what's typed when a check on the way back to the tab fails", async () => {
    let up = true;
    const requests = fakeServer({
      "GET /health": () => (up ? REPLIES["GET /health"] : status(503)),
      "GET /search": { organizations: [], contacts: [], deals: [] },
    });
    renderApp("/nowhere");
    const search = await screen.findByRole("combobox", {
      name: "Search organizations, contacts and deals",
    });
    await userEvent.type(search, "half typed");
    const checks = () => requests.filter((r) => r.path === "/health").length;
    const before = checks();

    up = false;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 61_000);
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await vi.waitFor(() => expect(checks()).toBeGreaterThan(before));
    await act(async () => {});

    expect(screen.queryByText(/Ordo can't reach its server/)).toBeNull();
    expect(search).toBeInTheDocument();
    expect(search).toHaveValue("half typed");
  });

  it("shows the not-found page for an unknown address", async () => {
    fakeServer();
    renderApp("/nowhere");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the dashboard" })).toHaveAttribute("href", "/");
  });

  it("keeps the sidebar when a screen crashes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // A dashboard without months can't draw its range, so the page throws while rendering.
    fakeServer({ "GET /dashboard": { ...DASHBOARD, months: [] } });
    renderApp("/");
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Sections" })).toBeInTheDocument();
  });

  it("shows messages in the current mode", async () => {
    fakeServer();
    renderApp("/nowhere");
    await screen.findByRole("heading", { level: 1, name: "Page not found" });
    act(() => {
      toast("Saved");
    });
    await screen.findByText("Saved");
    const toaster = () => document.querySelector("[data-sonner-toaster]");
    expect(toaster()).toHaveAttribute("data-sonner-theme", "light");
    act(() => setThemeChoice("dark"));
    expect(toaster()).toHaveAttribute("data-sonner-theme", "dark");
  });
});
