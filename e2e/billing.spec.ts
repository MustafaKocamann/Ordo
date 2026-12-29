import type { Page } from "@playwright/test";
import { expect, reseed, test, unique } from "./fixtures";

test.beforeEach(() => reseed());

const header = (page: Page) => page.locator("main header").first();

async function pick(page: Page, label: RegExp, option: RegExp | string) {
  await page.getByLabel(label).first().click();
  await page.getByRole("option", { name: option }).first().click();
}

test("a quote from a product: save, send, download, copy and decline", async ({ page }) => {
  await page.goto("/quotes");
  const show = page.getByRole("radiogroup", { name: "Show" });
  await expect(show.getByRole("radio", { name: "All 10" })).toBeChecked();
  await expect(show.getByRole("radio", { name: "Expired 1" })).toBeVisible();

  await page.getByRole("link", { name: "New quote" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "New quote" })).toBeVisible();
  await expect(page.getByTitle("PDF preview")).toBeVisible({ timeout: 20_000 });
  await pick(page, /Organization/, "Northgate Supply");
  await pick(page, /^Product/, /Steel shelving bay/);
  await expect(page.getByLabel(/Description/)).toHaveValue("Steel shelving bay, 2 m");
  await page.getByLabel(/Qty/).fill("3");
  await page.getByRole("button", { name: "Add line" }).click();
  const second = page.getByRole("group", { name: "Line 2" });
  await second.getByLabel(/Description/).fill("Delivery");
  await second.getByLabel(/Unit price/).fill("45.50");
  await expect(page.getByText("$612.50").first()).toBeVisible();

  await header(page).getByRole("button", { name: "Save quote" }).click();
  await expect(page.getByText("Quote saved")).toBeVisible();
  await expect(page).toHaveURL(/\/quotes\/11$/);
  await expect(page.getByRole("heading", { level: 1, name: /Q-0011/ })).toBeVisible();

  // A change, then Mark as sent saves it first
  await page.getByLabel("Notes").fill("Held for 30 days");
  await header(page).getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByText("Quote marked as sent")).toBeVisible();
  await expect(header(page).getByText("Sent", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Notes")).toBeDisabled();
  await page.reload();
  await expect(page.getByLabel("Notes")).toHaveValue("Held for 30 days");

  const download = page.waitForEvent("download");
  await header(page).getByRole("button", { name: "Download PDF" }).click();
  expect((await download).suggestedFilename()).toBe("Q-0011.pdf");

  await header(page).getByRole("button", { name: "Copy to new draft" }).click();
  await expect(page).toHaveURL(/\/quotes\/12$/);
  await expect(header(page).getByText("Draft", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Notes")).toHaveValue("Held for 30 days");

  await page.goto("/quotes/11");
  await header(page).getByRole("button", { name: "Decline" }).click();
  await expect(page.getByText("Quote declined")).toBeVisible();
  await expect(header(page).getByText("Declined", { exact: true })).toBeVisible();

  await page.goto("/quotes?show=declined");
  await expect(page.getByRole("link", { name: "Q-0011" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Q-0012" })).toBeHidden();
});

test("an accepted quote becomes an invoice, which is sent and paid", async ({ page }) => {
  await page.goto("/quotes/8"); // sent, six days ago
  await header(page).getByRole("button", { name: "Mark as accepted" }).click();
  await expect(page.getByText("Quote marked as accepted")).toBeVisible();
  await header(page).getByRole("button", { name: "Create invoice" }).click();
  await expect(page.getByText("Invoice created")).toBeVisible();
  await expect(page).toHaveURL(/\/invoices\/31$/);
  await expect(page.getByText("From Q-0008")).toBeVisible();

  await header(page).getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByText("Invoice marked as sent")).toBeVisible();
  await header(page).getByRole("button", { name: "Mark as paid" }).click();
  await expect(page.getByText("Invoice marked as paid")).toBeVisible();
  await expect(header(page).getByText("Paid", { exact: true })).toBeVisible();

  await page.goto("/quotes/8");
  await expect(page.getByText("Invoiced as INV-0031")).toBeVisible();
  await header(page).getByRole("button", { name: "Open invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/31$/);
  await expect(page.getByText("From Q-0008")).toBeVisible();
  await page.goto("/invoices?show=paid");
  await expect(page.getByRole("link", { name: "INV-0031" })).toBeVisible();
});

test("add, filter, pay and delete a bill", async ({ page }) => {
  const number = unique("ZB");
  await page.goto("/bills");
  const show = page.getByRole("radiogroup", { name: "Show" });
  await expect(show.getByRole("radio", { name: "All 50" })).toBeChecked();
  for (const name of ["Unpaid 8", "Overdue 4", "Paid 42"]) await expect(show.getByRole("radio", { name })).toBeVisible();

  await page.getByRole("button", { name: "New bill" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New bill" });
  await dialog.getByLabel("Bill number").fill(number);
  await dialog.getByLabel("Category").selectOption({ label: "Shipping" });
  await dialog.getByLabel("Supplier").fill("Riverbank Logistics");
  await dialog.getByLabel("Amount").fill("1,234.56");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Bill saved")).toBeVisible();
  await expect(show.getByRole("radio", { name: "Unpaid 9" })).toBeVisible();

  // The same number from the same supplier is refused
  await page.getByRole("button", { name: "New bill" }).first().click();
  await dialog.getByLabel("Bill number").fill(number.toLowerCase());
  await dialog.getByLabel("Category").selectOption({ label: "Shipping" });
  await dialog.getByLabel("Supplier").fill("riverbank  logistics");
  await dialog.getByLabel("Amount").fill("1");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("This supplier already has a bill with this number")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Discard" }).click();

  await show.getByRole("radio", { name: /^Paid/ }).click();
  await expect(page).toHaveURL(/show=paid/);
  await expect(page.getByRole("link", { name: number })).toBeHidden();
  await show.getByRole("radio", { name: /^Unpaid/ }).click();
  await page.getByRole("link", { name: number }).click();

  await expect(page.getByText("Not paid yet")).toBeVisible();
  await page.getByRole("button", { name: "Mark as paid" }).click();
  await expect(page.getByText("Bill marked as paid")).toBeVisible();
  await expect(page.getByText("Not paid yet")).toBeHidden();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Bill deleted")).toBeVisible();
  // The bill's page stays until the list is drawn (leaveDeleted), its Accounting panel's two links
  // to the bill with it, so the list comes first; `/\/bills/` matched `/bills/51` too.
  await expect(page).toHaveURL(/\/bills$/);
  await expect(page.getByRole("heading", { level: 1, name: "Bills" })).toBeVisible();
  await expect(page.getByRole("link", { name: number })).toBeHidden();
});
