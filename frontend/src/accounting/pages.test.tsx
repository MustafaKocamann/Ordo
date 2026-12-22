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

const PAGES: {
  path: string;
  en: string;
  tr: string;
  soon: string | null;
  soonTr: string | null;
}[] = [
  {
    path: "/accounting/profit-and-loss",
    en: "Profit and loss",
    tr: "Kâr ve zarar",
    soon: "Coming soon: what the business earned and spent each month, and the profit or loss that leaves.",
    soonTr: "Yakında: işletmenin her ay kazandığı ve harcadığı, ve geriye kalan kâr ya da zarar.",
  },
  {
    path: "/accounting/balance-sheet",
    en: "Balance sheet",
    tr: "Bilanço",
    soon: "Coming soon: what the business owns and owes on any day you choose.",
    soonTr: "Yakında: işletmenin seçtiğiniz bir günde sahip olduğu ve borçlu olduğu her şey.",
  },
  {
    path: "/accounting/journal",
    en: "Journal",
    tr: "Yevmiye defteri",
    // The Journal is built: its own tests are in journal.test.tsx.
    soon: null,
    soonTr: null,
  },
  {
    path: "/accounting/aged-balances",
    en: "Aged balances",
    tr: "Yaşlandırılmış bakiyeler",
    soon: "Coming soon: what customers owe us and what we owe suppliers, by how long it has been due.",
    soonTr:
      "Yakında: müşterilerin bize ve bizim tedarikçilere olan borcu, vadesinden bu yana geçen süreye göre.",
  },
];

describe("Accounting pages", () => {
  const COMING = PAGES.filter((p) => p.soon !== null);

  it.each(COMING)("shows $en with its coming-soon line", async (page) => {
    fakeServer();
    renderApp(page.path);
    expect(await screen.findByRole("heading", { level: 1, name: page.en })).toBeInTheDocument();
    expect(screen.getByText(page.soon as string)).toBeInTheDocument();
  });

  it.each(COMING)("shows $tr with its coming-soon line in Turkish", async (page) => {
    applyLanguage("tr");
    fakeServer();
    renderApp(page.path);
    expect(await screen.findByRole("heading", { level: 1, name: page.tr })).toBeInTheDocument();
    expect(screen.getByText(page.soonTr as string)).toBeInTheDocument();
  });

  it("shows the Journal in place of its coming-soon line", async () => {
    fakeServer({ "GET /accounting/journal": { total: 0, entries: [] } });
    renderApp("/accounting/journal");
    expect(await screen.findByRole("heading", { level: 1, name: "Journal" })).toBeInTheDocument();
    expect(await screen.findByText("No entries yet.")).toBeInTheDocument();
    expect(screen.queryByText(/^Coming soon/)).not.toBeInTheDocument();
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
    const current = sections.querySelector('[aria-current="page"]');
    expect(current).toHaveTextContent("Accounting");
    expect(current).toHaveAttribute("href", "/accounting");
  });
});
