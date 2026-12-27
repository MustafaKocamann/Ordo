// Visits every route and opens every dialog, so screens no other test reaches are checked
// for console errors too. The fixture fails the test on any console error.
import type { Page } from "@playwright/test";
import { API, expect, reseed, signInAsLale, test } from "./fixtures";

test.beforeAll(() => reseed());

async function openAndClose(page: Page, button: string, dialogName: string | RegExp, role: "dialog" | "alertdialog" = "dialog") {
  await page.getByRole("button", { name: button, exact: true }).first().click();
  const dialog = page.getByRole(role, { name: dialogName });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

// Each visit runs in light mode and again in dark mode.
for (const mode of ["light", "dark"]) {
  test.describe(`${mode} mode`, () => {
    test.beforeEach(async ({ page }) => {
      // Only in the page itself: the PDF preview's frame is Chrome's viewer, which has no localStorage.
      await page.addInitScript((m) => {
        if (window === window.top) localStorage.setItem("ordo.theme", m);
      }, mode);
    });

    // The walks are split by area, so none of them comes near the 30-second test limit.
    test("the dashboard, the top bar and the pipeline, with their dialogs", async ({ page }) => {
      await page.goto("/");
      await openAndClose(page, "New deal", "New deal");
      // The top bar's search results, and its "no matches" line.
      const search = page.getByRole("combobox", { name: "Search organizations, contacts and deals" });
      await search.fill("north");
      await expect(page.getByRole("listbox")).toBeVisible();
      await search.fill("no such thing at all");
      await expect(page.getByText('No matches for "no such thing at all".')).toBeVisible();
      await search.press("Escape");
      await search.press("Escape");
      // The account menu.
      await page.getByRole("button", { name: "Account menu" }).click();
      await expect(page.getByRole("menu")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toBeHidden();
      for (const p of ["Last 6 months", "This year", "Last 12 months"]) await page.getByRole("radio", { name: p }).click();
      // The Copilot panel: a question answered with a tool, a new conversation, and closed.
      await page.getByRole("button", { name: "Copilot", exact: true }).click();
      const copilot = page.getByRole("complementary", { name: "Copilot" });
      await copilot.getByRole("textbox", { name: "Ask Copilot" }).fill("Which deals closed this month?");
      await page.keyboard.press("Enter");
      await expect(copilot.getByText(/deals closed this month\.$/)).toBeVisible();
      await copilot.getByRole("button", { name: "New conversation" }).click();
      await copilot.getByRole("button", { name: "Close Copilot" }).click();
      await expect(copilot).toBeHidden();

      await page.goto("/pipeline");
      await openAndClose(page, "New deal", "New deal");
      await openAndClose(page, "Add deal in Won", "New deal");
    });

    for (const [path, button, title, noun] of [
      ["/deals", "New deal", "New deal", "deals"],
      ["/contacts", "New contact", "New contact", "contacts"],
      ["/organizations", "New organization", "New organization", "organizations"],
      ["/products", "New product", "New product", "products"],
      ["/bills", "New bill", "New bill", "bills"],
    ])
    test(`${path} and its dialogs`, async ({ page }) => {
      {
        await page.goto(path);
        await openAndClose(page, button, title);
        const first = page.locator("tbody tr").first();
        await first.getByRole("button", { name: /^Actions for/ }).click();
        await page.getByRole("menuitem", { name: "Edit" }).click();
        await expect(page.getByRole("dialog", { name: /^Edit/ })).toBeVisible();
        await page.keyboard.press("Escape");
        await first.getByRole("button", { name: /^Actions for/ }).click();
        await page.getByRole("menuitem", { name: "Delete" }).click();
        await expect(page.getByRole("alertdialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await page.getByRole("searchbox", { name: `Search ${noun}` }).fill("no such thing at all");
        await expect(page.getByText(`No ${noun} match`)).toBeVisible();
      }
    });

    test("the quote and invoice lists, with every filter", async ({ page }) => {
      for (const [path, noun] of [
        ["/quotes", "quotes"],
        ["/invoices", "invoices"],
      ]) {
        await page.goto(path);
        for (const radio of await page.getByRole("radiogroup", { name: "Show" }).getByRole("radio").all()) await radio.click();
        const first = page.locator("tbody tr").first();
        await page.getByRole("radio", { name: /^All/ }).click();
        await first.getByRole("button", { name: /^Actions for/ }).click();
        await page.getByRole("menuitem", { name: "Delete" }).click();
        await expect(page.getByRole("alertdialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await page.getByRole("searchbox", { name: `Search ${noun}` }).fill("no such thing at all");
        await expect(page.getByText(`No ${noun} match`)).toBeVisible();
      }
    });

    test("every CRM record page and the bill page, with their dialogs", async ({ page, request }) => {
      const deal = ((await (await request.get(`${API}/deals`)).json()) as { id: number; contact_id: number | null }[]).find((d) => d.contact_id)!;

      await page.goto(`/deals/${deal.id}`);
      await openAndClose(page, "Edit", "Edit deal");
      await openAndClose(page, "Delete", /^Delete /, "alertdialog");
      await openAndClose(page, "Log activity", "Log activity");
      const edit = page.getByRole("button", { name: /^Edit "/ }).first();
      if (await edit.count()) {
        await edit.click();
        await expect(page.getByRole("dialog", { name: "Edit activity" })).toBeVisible();
        await page.keyboard.press("Escape");
      }

      await page.goto(`/contacts/${deal.contact_id}`);
      await openAndClose(page, "Edit", "Edit contact");
      await openAndClose(page, "Delete", /^Delete /, "alertdialog");
      await openAndClose(page, "Log activity", "Log activity");

      await page.goto("/organizations/1");
      await openAndClose(page, "Edit", "Edit organization");
      await openAndClose(page, "Delete", /^Delete /, "alertdialog");
      await openAndClose(page, "New contact", "New contact");

      await page.goto("/products/1");
      await openAndClose(page, "Edit", "Edit product");
      await openAndClose(page, "Delete", /^Delete /, "alertdialog");

      await page.goto("/bills/1");
      await openAndClose(page, "Edit", "Edit bill");
      await openAndClose(page, "Delete", /^Delete /, "alertdialog");
    });

    for (const path of ["/quotes/1", "/quotes/10", "/quotes/new", "/invoices/1", "/invoices/8", "/invoices/new"])
    test(`${path} and its preview`, async ({ page }) => {
      await page.goto(path);
      // A busy machine can take several seconds to draw a preview.
      await expect(page.getByTitle("PDF preview")).toBeVisible({ timeout: 20_000 });
      if (path === "/quotes/10") await openAndClose(page, "Delete", /^Delete /, "alertdialog");
    });

    test("the four Accounting pages and a ledger", async ({ page }) => {
      for (const [path, heading] of [
        ["/accounting/profit-and-loss", "Profit and loss"],
        ["/accounting/balance-sheet", "Balance sheet"],
        ["/accounting/journal", "Journal"],
        ["/accounting/aged-balances", "Aged balances"],
        ["/accounting/accounts/cash", "Cash"],
      ]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      }
    });

    test("Company settings and its dialogs, and the setup screen", async ({ page }) => {
      await page.goto("/settings/company");
      await expect(page.getByRole("heading", { level: 1, name: "Company settings" })).toBeVisible();
      await openAndClose(page, "Edit", "Edit company");
      await openAndClose(page, "Add member", "Add member");
      await openAndClose(page, "Remove sam@ordo.local", "Remove sam@ordo.local?", "alertdialog");

      await signInAsLale(page);
      await expect(page.getByRole("heading", { level: 1, name: "Set up your company" })).toBeVisible();
      await page.getByRole("button", { name: "Create company" }).click();
      await expect(page.getByText("Enter a name")).toBeVisible();
    });

    test("Import records, read and previewed", async ({ page }) => {
      await page.goto("/import");
      await expect(page.getByRole("heading", { level: 1, name: "Import records" })).toBeVisible();
      await page.getByRole("radio", { name: "Paste the rows" }).click();
      await page.getByLabel("Rows to import").fill("Name,Website\nConsole Check Ltd,console.example\n");
      await page.getByRole("button", { name: "Read the data" }).click();
      await expect(page.getByRole("table", { name: "Preview" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Import 1 record" })).toBeEnabled();
    });

    test("the not-found pages and the discard question", async ({ page }) => {
      for (const path of ["/deals/99999", "/contacts/99999", "/organizations/99999", "/products/99999", "/quotes/99999", "/invoices/99999", "/bills/99999", "/nowhere"]) {
        await page.goto(path);
        await expect(page.locator("main h1")).toBeVisible();
      }
      await page.goto("/organizations");
      await page.getByRole("button", { name: "New organization" }).click();
      await page.getByRole("dialog").getByLabel("Name").fill("Something");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("alertdialog", { name: "Discard changes?" })).toBeVisible();
      await page.getByRole("button", { name: "Discard" }).click();
    });
  });
}
