// The top bar's search, by keyboard alone from Ctrl+K: each kind found by part of its name, ignoring
// capitals, letter marks and the Turkish I, and opened with Enter.
import type { Page } from "@playwright/test";
import { API, apiPost, expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

type Named = { id: number; name: string };

/** A record whose name no other record of its kind has, so the search opens that one. */
const onlyOne = (records: Named[]) => records.find((r) => records.filter((o) => o.name === r.name).length === 1)!;

/** From anywhere: Ctrl+K, the query, the arrows down to `name`, and Enter. */
async function searchAndOpen(page: Page, query: string, name: string) {
  await page.keyboard.press("Control+K");
  const box = page.getByRole("combobox", { name: "Search organizations, contacts and deals" });
  await expect(box).toBeFocused();
  await page.keyboard.type(query);
  const options = page.getByRole("listbox").getByRole("option");
  await expect(options.filter({ hasText: name }).first()).toBeVisible();
  const names = await options.allTextContents();
  const at = names.findIndex((text) => text.startsWith(name));
  for (let i = 0; i <= at; i++) await page.keyboard.press("ArrowDown");
  await expect(options.nth(at)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(box).toHaveValue("");
}

test("finds an organization, a contact and a deal by part of the name, and opens each", async ({ page, request }) => {
  const contact = onlyOne((await (await request.get(`${API}/contacts`)).json()) as Named[]);
  const deal = onlyOne((await (await request.get(`${API}/deals`)).json()) as Named[]);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();

  await searchAndOpen(page, "NORTHGATE", "Northgate Supply");
  expect(new URL(page.url()).pathname).toMatch(/^\/organizations\/\d+$/);

  await searchAndOpen(page, contact.name.slice(1).toLowerCase(), contact.name);
  expect(new URL(page.url()).pathname).toBe(`/contacts/${contact.id}`);

  await searchAndOpen(page, deal.name.slice(1).toUpperCase(), deal.name);
  expect(new URL(page.url()).pathname).toBe(`/deals/${deal.id}`);
});

test("finds a new Çelik Yapı by typing celik", async ({ page }) => {
  const name = unique("Çelik Yapı");
  const org = await apiPost<Named>(page, "/organizations", { name });
  await page.goto("/pipeline");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await searchAndOpen(page, `celik yapi ${name.split(" ").at(-1)}`, name);
  expect(new URL(page.url()).pathname).toBe(`/organizations/${org.id}`);
});

test("says when nothing matches", async ({ page }) => {
  await page.goto("/deals");
  await expect(page.getByRole("heading", { level: 1, name: "Deals" })).toBeVisible();
  await page.keyboard.press("Control+K");
  await page.keyboard.type("zzzz nothing");
  await expect(page.getByText('No matches for "zzzz nothing".')).toBeVisible();
});
