import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DASHBOARD, fakeServer, renderApp } from "../crm/testing";
import { applyLanguage } from "../i18n";
import { setTheme } from "../theme";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  applyLanguage("en");
  setTheme("light");
  localStorage.clear();
});

describe("AppLayout", () => {
  it("marks the current section and moves focus to the new page's heading", async () => {
    fakeServer();
    renderApp("/contacts");
    const nav = await screen.findByRole("navigation", { name: "Sections" });
    expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent("Contacts");
    await userEvent.click(screen.getByRole("link", { name: "Organizations" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Organizations" });
    await vi.waitFor(() => expect(heading).toHaveFocus());
  });

  it("shows the sample-data note with the reset command", async () => {
    fakeServer();
    renderApp("/contacts");
    expect(await screen.findByText("npm run seed")).toBeInTheDocument();
  });

  it("says the server can't be reached, and asks again on Try again", async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetch);
    renderApp("/contacts");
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
    renderApp("/contacts");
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
    renderApp("/contacts");
    const heading = await screen.findByRole("heading", { level: 1, name: "Contacts" });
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
    renderApp("/contacts");
    const theme = await screen.findByRole("radiogroup", { name: "Tema" });
    expect(
      within(theme)
        .getAllByRole("radio")
        .map((r) => r.textContent),
    ).toEqual(["Açık", "Koyu"]);
  });

  it("shows messages in the current mode", async () => {
    fakeServer();
    renderApp("/contacts");
    await screen.findByRole("heading", { level: 1, name: "Contacts" });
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
