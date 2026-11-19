import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DASHBOARD, fakeServer, renderApp } from "../crm/testing";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
});
