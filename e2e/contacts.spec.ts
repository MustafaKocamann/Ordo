import { apiPost, expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

test("add a lead, a qualified contact and a customer, then filter by status", async ({ page }) => {
  const tag = unique("Zed");
  await page.goto("/contacts");
  for (const [status, label] of [
    ["lead", "Lead"],
    ["qualified", "Qualified"],
    ["customer", "Customer"],
  ] as const) {
    await page.getByRole("button", { name: "New contact" }).click();
    const dialog = page.getByRole("dialog", { name: "New contact" });
    await dialog.getByLabel("Name").fill(`${tag} ${label}`);
    await dialog.getByLabel("Email").fill(`${tag.replace(/\W/g, "").toLowerCase()}.${status}@mail.example`);
    await dialog.getByLabel("Organization").click();
    await dialog.getByRole("option", { name: "Corbel Packaging" }).click();
    if (status !== "lead") await dialog.getByRole("radio", { name: label }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  }

  await page.getByRole("searchbox", { name: "Search contacts" }).fill(tag);
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await page.getByRole("radio", { name: /^Customer/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByRole("link", { name: `${tag} Customer` })).toBeVisible();
  await expect(page).toHaveURL(/status=customer/);

  // The filter is kept on refresh
  await page.reload();
  await expect(page.getByRole("radio", { name: /^Customer/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: /^Lead/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByRole("link", { name: `${tag} Lead` })).toBeVisible();
});

test("a duplicate email shows the server's message on the field", async ({ page }) => {
  const email = `${unique("dup").replace(/\W/g, "")}@mail.example`;
  await apiPost(page, "/contacts", { name: unique("First"), email });
  await page.goto("/contacts");
  await page.getByRole("button", { name: "New contact" }).click();
  const dialog = page.getByRole("dialog", { name: "New contact" });
  await dialog.getByLabel("Name").fill("Second Person");
  await dialog.getByLabel("Email").fill(email.toUpperCase());
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Another contact already uses this email")).toBeVisible();
  await expect(dialog.getByLabel("Name")).toHaveValue("Second Person");
});

test("the contact page shows the organization and deals", async ({ page }) => {
  await page.goto("/organizations");
  await page.getByRole("link", { name: "Alder & Finch Furniture" }).click();
  await page.getByRole("region", { name: "Contacts" }).getByRole("link").first().click();
  await expect(page.getByRole("link", { name: "Alder & Finch Furniture" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Deals as main contact" })).toBeVisible();
});

test("deleting a contact explains what is kept", async ({ page }) => {
  const contact = await apiPost<{ id: number; name: string }>(page, "/contacts", { name: unique("Leaving Person") });
  await page.goto("/contacts");
  await page.getByRole("searchbox", { name: "Search contacts" }).fill(contact.name);
  await page.getByRole("button", { name: `Actions for ${contact.name}` }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirm = page.getByRole("alertdialog", { name: `Delete ${contact.name}?` });
  await expect(confirm).toContainText("This can't be undone.");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText(`No contacts match "${contact.name}".`)).toBeVisible();
  // After a delete with nothing left, focus goes to the search box
  await expect(page.getByRole("searchbox", { name: "Search contacts" })).toBeFocused();
});
