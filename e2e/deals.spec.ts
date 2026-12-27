import { apiPost, expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

test("add, search, sort, edit and delete a deal", async ({ page }) => {
  const name = unique("Steel racking");
  await page.goto("/deals");

  await page.getByRole("button", { name: "New deal" }).click();
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Organization").click();
  await dialog.getByRole("option", { name: "Corbel Packaging" }).click();
  await dialog.getByLabel("Main contact").click();
  await dialog.getByRole("option").nth(1).click();
  await dialog.getByLabel("Stage").selectOption("proposal");
  await expect(dialog.getByLabel("Probability")).toHaveValue("60");
  await dialog.getByLabel("Value").fill("12,500");
  await dialog.getByLabel("Close date").fill("2026-12-15");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // Search
  await page.getByRole("searchbox", { name: "Search deals" }).fill(name);
  const row = page.locator("tbody tr");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Corbel Packaging");
  await expect(row).toContainText("Proposal");
  await expect(row).toContainText("$12,500");
  await expect(row).toContainText("60%");
  await expect(row).toContainText("15 Dec 2026");

  // Sort by value, descending
  await page.getByRole("searchbox", { name: "Search deals" }).fill("");
  await page.getByRole("button", { name: "Value" }).click();
  await page.getByRole("button", { name: "Value" }).click();
  await expect(page.getByRole("columnheader", { name: /Value/ })).toHaveAttribute("aria-sort", "descending");
  const values = await page.locator("tbody tr td:nth-child(5)").allTextContents();
  const numbers = values.map((v) => Number(v.replace(/[$,]/g, "")));
  expect(numbers).toEqual([...numbers].sort((a, b) => b - a));

  // Edit
  await page.getByRole("searchbox", { name: "Search deals" }).fill(name);
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit deal" });
  await edit.getByLabel("Value").fill("13000.50");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(row).toContainText("$13,001");

  // Survives a refresh
  await page.reload();
  await expect(page.locator("tbody tr")).toContainText("$13,001");

  // Delete
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("alertdialog", { name: `Delete ${name}?` }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText(`No deals match "${name}".`)).toBeVisible();
});

test("late deals carry a Late badge in the table and on the deal page", async ({ page }) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Late Co") });
  const deal = await apiPost<{ id: number; name: string }>(page, "/deals", {
    name: unique("Overdue order"), organization_id: org.id, stage: "negotiation", value_cents: 500000, probability: 80, close_date: "2026-11-06",
  });
  await page.goto(`/deals?q=${encodeURIComponent(deal.name)}`);
  await expect(page.locator("tbody tr")).toContainText("Late");
  await expect(page.locator("tbody tr")).toContainText("12 days late");
  await page.getByRole("link", { name: deal.name }).click();
  await expect(page.getByRole("heading", { level: 1, name: deal.name })).toBeVisible();
  await expect(page.getByText("12 days late")).toBeVisible();
});

test("the deal page shows organization, main contact and timeline", async ({ page }) => {
  await page.goto("/deals");
  await page.locator("tbody tr").first().getByRole("link").click();
  await expect(page.getByRole("heading", { level: 2, name: "Timeline" })).toBeVisible();
  await expect(page.getByText("Organization", { exact: true })).toBeVisible();
  await expect(page.getByText("Main contact", { exact: true })).toBeVisible();
});

test("the stage selector applies the stage rules and records the change", async ({ page }) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Stage Co") });
  const deal = await apiPost<{ id: number }>(page, "/deals", {
    name: unique("Stage deal"), organization_id: org.id, stage: "new", value_cents: 100000, probability: 15, close_date: "2027-01-20",
  });
  await page.goto(`/deals/${deal.id}`);
  await page.getByLabel("Move to stage").selectOption("won");
  await expect(page.getByText("Moved to Won")).toBeVisible();
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await expect(page.getByText("18 Nov 2026", { exact: true })).toBeVisible();
  await expect(page.getByText("Moved from New to Won")).toBeVisible();
});

test("the stage selector keeps its focus while a move by keyboard saves", async ({ page }) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Focus Co") });
  const deal = await apiPost<{ id: number }>(page, "/deals", {
    name: unique("Focus deal"), organization_id: org.id, stage: "new", value_cents: 100000, probability: 15, close_date: "2027-01-20",
  });
  // The move is held a moment, so the select is drawn while it saves. A disabled select loses its
  // focus to the page in Chrome, which jsdom doesn't show.
  await page.route(`**/api/deals/${deal.id}/move`, async (route) => {
    await new Promise((r) => setTimeout(r, 300));
    await route.continue();
  });
  await page.goto(`/deals/${deal.id}`);
  const select = page.getByLabel("Move to stage");
  await select.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByText("Moved to Qualified")).toBeVisible();
  await expect(select).toHaveValue("qualified");
  await expect(select).toBeFocused();
});

test("a missing deal shows its not-found page", async ({ page }) => {
  await page.goto("/deals/99999");
  await expect(page.getByRole("heading", { name: "This deal doesn't exist." })).toBeVisible();
});
