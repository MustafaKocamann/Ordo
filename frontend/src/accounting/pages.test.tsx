import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeServer, renderApp } from "../crm/testing";
import { stopAuth } from "../auth";
import { applyLanguage } from "../i18n";

afterEach(() => {
  cleanup();
  stopAuth();
  vi.unstubAllGlobals();
  applyLanguage("en");
  localStorage.clear();
});

// All four are built: each has its own tests (ProfitLossPage.test.tsx, BalanceSheetPage.test.tsx,
// journal.test.tsx and AgedBalancesPage.test.tsx).
const PAGES = [
  { path: "/accounting/profit-and-loss", en: "Profit and loss", tr: "Kâr ve zarar" },
  { path: "/accounting/balance-sheet", en: "Balance sheet", tr: "Bilanço" },
  { path: "/accounting/journal", en: "Journal", tr: "Yevmiye defteri" },
  { path: "/accounting/aged-balances", en: "Aged balances", tr: "Yaşlandırılmış bakiyeler" },
];

describe("Accounting pages", () => {
  it.each(PAGES)("shows $en as its heading, with no coming-soon line", async (page) => {
    fakeServer();
    renderApp(page.path);
    expect(await screen.findByRole("heading", { level: 1, name: page.en })).toBeInTheDocument();
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
  });

  it.each(PAGES)("shows $tr as its heading in Turkish", async (page) => {
    applyLanguage("tr");
    fakeServer();
    renderApp(page.path);
    expect(await screen.findByRole("heading", { level: 1, name: page.tr })).toBeInTheDocument();
    expect(screen.queryByText(/yakında/i)).not.toBeInTheDocument();
  });

  it("shows the Journal's entries under its heading", async () => {
    fakeServer({ "GET /accounting/journal": { total: 0, entries: [] } });
    renderApp("/accounting/journal");
    expect(await screen.findByRole("heading", { level: 1, name: "Journal" })).toBeInTheDocument();
    expect(await screen.findByText("No entries yet.")).toBeInTheDocument();
  });

  it("lands on Profit and loss from /accounting", async () => {
    fakeServer();
    const router = renderApp("/accounting");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Profit and loss" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/accounting/profit-and-loss");
  });

  it.each(PAGES)(
    "marks $en as the current link of the four, and reaches the others",
    async (page) => {
      fakeServer();
      renderApp(page.path);
      const nav = await screen.findByRole("navigation", { name: "Accounting" });
      const links = within(nav).getAllByRole("link");
      expect(links.map((l) => l.textContent)).toEqual(PAGES.map((p) => p.en));
      const current = links.filter((l) => l.getAttribute("aria-current") === "page");
      expect(current).toHaveLength(1);
      expect(current[0]).toHaveTextContent(page.en);
    },
  );

  it("goes to another report from the row of links", async () => {
    fakeServer();
    renderApp("/accounting/profit-and-loss");
    const nav = await screen.findByRole("navigation", { name: "Accounting" });
    await userEvent.click(within(nav).getByRole("link", { name: "Journal" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Journal" })).toBeInTheDocument();
    const row = screen.getByRole("navigation", { name: "Accounting" });
    expect(within(row).getByRole("link", { name: "Journal" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("names the row of links in Turkish", async () => {
    applyLanguage("tr");
    fakeServer();
    renderApp("/accounting/journal");
    expect(await screen.findByRole("navigation", { name: "Muhasebe" })).toBeInTheDocument();
  });

  it.each(PAGES)("keeps Accounting current in the sidebar on $en", async (page) => {
    fakeServer();
    renderApp(page.path);
    const sections = await screen.findByRole("navigation", { name: "Sections" });
    const current = within(sections).getByRole("link", { current: "page" });
    expect(current).toHaveTextContent("Accounting");
    expect(current).toHaveAttribute("href", "/accounting");
  });
});
