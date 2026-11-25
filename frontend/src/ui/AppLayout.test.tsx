import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DASHBOARD, fakeServer, renderApp } from "../crm/testing";
import { stopAuth } from "../auth";
import { applyLanguage } from "../i18n";
import { setTheme } from "../theme";

// The sidebar tests render the not-found page, which loads no data, so each takes only the
// layout's own work. The first test is the one that needs a real screen to navigate away from.
//
// The first whole-app render in a file pays for loading every screen's code and the first
// navigation, about 0.8 s that none of the tests is about. It's paid here, outside the 1 s a test
// gets, so every test measures only its own work.
beforeAll(async () => {
  fakeServer();
  renderApp("/contacts");
  await userEvent.click(await screen.findByRole("link", { name: "Organizations" }));
  await screen.findByRole("heading", { level: 1, name: "Organizations" });
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  applyLanguage("en");
  setTheme("light");
  localStorage.clear();
});

describe("AppLayout", () => {
  it("marks the current section", async () => {
    fakeServer();
    renderApp("/contacts");
    const nav = await screen.findByRole("navigation", { name: "Sections" });
    expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent("Contacts");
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

  it("holds the search box in the top bar's left slot, and Tab reaches it after the sidebar", async () => {
    fakeServer();
    renderApp("/nowhere");
    const left = await screen.findByTestId("top-bar-left");
    const search = within(left).getByRole("combobox", {
      name: "Search organizations, contacts and deals",
    });
    const sidebarLast = within(screen.getByRole("complementary")).getAllByRole("radio").at(-1)!;
    const heading = screen.getByRole("heading", { level: 1 });
    expect(
      sidebarLast.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(search.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the top bar on the pipeline, and the pipeline page still doesn't scroll", async () => {
    fakeServer();
    renderApp("/pipeline");
    const bar = await screen.findByTestId("top-bar");
    expect(bar).toHaveClass("shrink-0");
    expect(document.querySelector("main")).toHaveClass("h-screen", "flex", "flex-col");
  });

  it("has no sample-data note, and keeps the Language switch", async () => {
    fakeServer();
    renderApp("/nowhere");
    const sidebar = (await screen.findByRole("navigation", { name: "Sections" })).closest("aside");
    expect(screen.queryByText("npm run seed")).not.toBeInTheDocument();
    expect(screen.queryByText(/Sample data/)).not.toBeInTheDocument();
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

  it("has a Theme switch: one radio group, Light and Dark, with Light chosen at first", async () => {
    fakeServer();
    renderApp("/nowhere");
    const theme = await screen.findByRole("radiogroup", { name: "Theme" });
    const radios = within(theme).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Light", "Dark"]);
    expect(within(theme).getByRole("radio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    // One tab stop for the whole group.
    expect(radios.filter((r) => r.tabIndex === 0)).toHaveLength(1);
  });

  it("changes the mode with the arrow keys at once, on the same screen", async () => {
    fakeServer();
    renderApp("/nowhere");
    const heading = await screen.findByRole("heading", { level: 1, name: "Page not found" });
    const theme = screen.getByRole("radiogroup", { name: "Theme" });
    within(theme).getByRole("radio", { name: "Light" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(within(theme).getByRole("radio", { name: "Dark" })).toHaveFocus();
    expect(within(theme).getByRole("radio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(heading).toBeInTheDocument();
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("reads Tema / Açık / Koyu in Turkish", async () => {
    applyLanguage("tr");
    fakeServer();
    renderApp("/nowhere");
    const theme = await screen.findByRole("radiogroup", { name: "Tema" });
    expect(
      within(theme)
        .getAllByRole("radio")
        .map((r) => r.textContent),
    ).toEqual(["Açık", "Koyu"]);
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
    act(() => setTheme("dark"));
    expect(toaster()).toHaveAttribute("data-sonner-theme", "dark");
  });
});
