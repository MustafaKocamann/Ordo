import { expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

test("add, search, sort, edit, archive, make active and delete a product", async ({ page }) => {
  const name = unique("Zinc wall anchor");
  await page.goto("/products");
  const search = page.getByRole("searchbox", { name: "Search products" });
  const show = page.getByRole("radiogroup", { name: "Show" });

  // The sample catalogue: active products only, by name
  await expect(show.getByRole("radio", { name: "Active 13" })).toBeChecked();
  const firstRow = page.locator("tbody tr").first();
  await expect(firstRow).toContainText("Brake-line fitting set");
  await expect(page.getByRole("link", { name: "Fluorescent tube, 1.5 m" })).toBeHidden();

  // Add
  await page.getByRole("button", { name: "New product" }).click();
  const dialog = page.getByRole("dialog", { name: "New product" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Unit price").fill("1,250.5");
  await dialog.getByLabel("Description").fill("Stainless, for masonry");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Product saved")).toBeVisible();

  // Search, by name and by description
  await search.fill(name.slice(0, 14));
  const row = page.locator("tbody tr", { hasText: name });
  await expect(row).toContainText("$1,250.50");
  await search.fill("masonry");
  await expect(page.getByRole("link", { name })).toBeVisible();
  await search.fill("");

  // Sort by price, highest first, kept after a refresh
  await page.getByRole("button", { name: "Unit price" }).click();
  await page.getByRole("button", { name: "Unit price" }).click();
  await expect(firstRow).toContainText("Rooftop HVAC unit");
  await page.reload();
  await expect(page.getByRole("columnheader", { name: /Unit price/ })).toHaveAttribute("aria-sort", "descending");
  await expect(firstRow).toContainText("$4,200.00");

  // Edit and archive from the row menu
  await search.fill(name);
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit product" });
  await expect(edit.getByLabel("Unit price")).toHaveValue("1250.50");
  await edit.getByLabel("Unit price").fill("1,199.99");
  await edit.getByRole("checkbox", { name: "Archived" }).check();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByText("No products match")).toBeVisible();

  // It's under Archived, in the address and after a refresh
  await show.getByRole("radio", { name: /^Archived/ }).click();
  await expect(page).toHaveURL(/show=archived/);
  await page.reload();
  await expect(page.locator("tbody tr", { hasText: name })).toContainText("$1,199.99");

  // Its page says it's archived; make it active again from there
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByLabel("Details")).toContainText("Archived");
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("dialog", { name: "Edit product" }).getByRole("checkbox", { name: "Archived" }).uncheck();
  await page.getByRole("dialog", { name: "Edit product" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByLabel("Details")).toContainText("Active");

  // Back in Active, then deleted from its page
  await page.goto("/products");
  await search.fill(name);
  await expect(page.getByRole("link", { name })).toBeVisible();
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  const confirm = page.getByRole("alertdialog", { name: `Delete ${name}?` });
  await expect(confirm).toContainText("This can't be undone.");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await page.getByRole("searchbox", { name: "Search products" }).fill(name);
  await expect(page.getByText(`No products match "${name}".`)).toBeVisible();
});

test("a product's name must be unique, and its price can't be negative", async ({ page }) => {
  await page.goto("/products");
  await page.getByRole("button", { name: "New product" }).click();
  const dialog = page.getByRole("dialog", { name: "New product" });
  await dialog.getByLabel("Name").fill("  steel SHELVING bay, 2 m ");
  await dialog.getByLabel("Unit price").fill("-3");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter an amount of $0 or more")).toBeVisible();
  await dialog.getByLabel("Unit price").fill("3");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("A product with this name already exists").first()).toBeVisible();
});
