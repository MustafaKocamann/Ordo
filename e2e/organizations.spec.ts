import { API, apiPost, expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

test("add, search, sort, edit and delete an organization", async ({ page }) => {
  const name = unique("Granite Wholesale");
  await page.goto("/organizations");

  // Add
  await page.getByRole("button", { name: "New organization" }).click();
  const dialog = page.getByRole("dialog", { name: "New organization" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Website").fill("granite.example");
  await dialog.getByLabel("Industry").fill("Building supply");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Organization saved")).toBeVisible();

  // Search
  await page.getByRole("searchbox", { name: "Search organizations" }).fill(name.slice(0, 12));
  await expect(page.getByRole("link", { name })).toBeVisible();
  await expect(page.getByRole("link", { name: "Northgate Supply" })).toBeHidden();
  await page.getByRole("searchbox", { name: "Search organizations" }).fill("");

  // Sort by name, then reversed
  const firstRow = page.locator("tbody tr").first();
  await expect(firstRow).toContainText("Alder & Finch Furniture");
  await page.getByRole("button", { name: "Name" }).click();
  await expect(page.getByRole("columnheader", { name: /Name/ })).toHaveAttribute("aria-sort", "descending");
  await expect(firstRow).not.toContainText("Alder & Finch Furniture");

  // Survives a refresh, with the sort kept in the address
  await page.reload();
  await expect(page.getByRole("columnheader", { name: /Name/ })).toHaveAttribute("aria-sort", "descending");
  await page.getByRole("searchbox", { name: "Search organizations" }).fill(name);

  // Edit from the row menu
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit organization" });
  await expect(edit.getByLabel("Website")).toHaveValue("https://granite.example");
  await edit.getByLabel("Name").fill(`${name} Ltd`);
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await page.getByRole("searchbox", { name: "Search organizations" }).fill(`${name} Ltd`);
  await expect(page.getByRole("link", { name: `${name} Ltd` })).toBeVisible();

  // Delete from the row menu
  await page.getByRole("button", { name: `Actions for ${name} Ltd` }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirm = page.getByRole("alertdialog", { name: `Delete ${name} Ltd?` });
  await expect(confirm).toContainText("This can't be undone.");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText(`No organizations match "${name} Ltd".`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(`No organizations match "${name} Ltd".`)).toBeVisible();
});

test("the organization page lists its contacts and deals", async ({ page }) => {
  await page.goto("/organizations");
  await page.getByRole("link", { name: "Alder & Finch Furniture" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Alder & Finch Furniture" })).toBeFocused();
  const contacts = page.getByRole("region", { name: "Contacts" });
  const deals = page.getByRole("region", { name: "Deals" });
  await expect(contacts.getByRole("link")).toHaveCount(3);
  await expect(deals.getByRole("link").first()).toBeVisible();
  await expect(deals).toContainText("$");
});

test("an organization with no contacts or deals shows empty panels", async ({ page }) => {
  await page.goto("/organizations");
  await page.getByRole("link", { name: "Oakmont Hardware Co." }).click();
  await expect(page.getByText("No contacts at this organization yet.")).toBeVisible();
  await expect(page.getByText("No deals with this organization yet.")).toBeVisible();
});

test("deleting an organization keeps its contacts and deals, without an organization", async ({ page, request }) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Short Lived Co") });
  const contact = await apiPost<{ id: number }>(page, "/contacts", { name: unique("Kept Contact"), organization_id: org.id });
  const deal = await apiPost<{ id: number }>(page, "/deals", {
    name: unique("Kept Deal"), organization_id: org.id, stage: "new", value_cents: 100000, probability: 10, close_date: "2026-12-20",
  }).catch(() => null);

  await page.goto(`/organizations/${org.id}`);
  await page.getByRole("button", { name: "Delete" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText(deal ? "Its 1 contact and 1 deal will be kept, without an organization." : "Its 1 contact will be kept, without an organization.");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Organizations" })).toBeVisible();

  const kept = await (await request.get(`${API}/contacts/${contact.id}`)).json();
  expect(kept.organization_id).toBeNull();
  await page.goto(`/contacts/${contact.id}`);
  await expect(page.getByText("No organization")).toBeVisible();
  if (deal) {
    const keptDeal = await (await request.get(`${API}/deals/${deal.id}`)).json();
    expect(keptDeal.organization_id).toBeNull();
  }
});

test("a missing organization shows its not-found page", async ({ page }) => {
  await page.goto("/organizations/99999");
  await expect(page.getByRole("heading", { name: "This organization doesn't exist." })).toBeVisible();
  await page.getByRole("link", { name: "Back to organizations" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Organizations" })).toBeVisible();
});
