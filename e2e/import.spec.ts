// Import records: Data Loader exports read by the fixed rules, a paste with columns Ordo doesn't
// know mapped by the fake model, and mapping by hand sending nothing to it (docs/specs/import.md).
import type { Page } from "@playwright/test";
import { expect, test, unique } from "./fixtures";

/** A Data Loader export: every value quoted, capital headers, CRLF line ends. */
function dataLoader(headers: string[], rows: string[][]) {
  const line = (values: string[]) => values.map((v) => `"${v.replace(/"/g, '""')}"`).join(",");
  return Buffer.from([line(headers), ...rows.map(line)].join("\r\n") + "\r\n", "utf8");
}

async function chooseFile(page: Page, name: string, buffer: Buffer) {
  await page.goto("/import");
  await page.getByLabel("CSV file").setInputFiles({ name, mimeType: "text/csv", buffer });
  await page.getByRole("button", { name: "Read the data" }).click();
}

const previewRow = (page: Page, text: string) =>
  page.getByRole("table", { name: "Preview" }).getByRole("row").filter({ hasText: text });

test("Data Loader exports of accounts and opportunities, linked by name, and the same file twice", async ({ page }) => {
  const kestrel = unique("Import Kestrel");
  const harbor = unique("Import Harbor");
  const accounts = dataLoader(
    ["ID", "NAME", "WEBSITE", "INDUSTRY", "DESCRIPTION", "OWNERID"],
    [
      ["0015g00000A1", kestrel, "kestrel.example", "Transport", "Fleet of 40 trucks", "0055g00000X1"],
      ["0015g00000A2", harbor, "https://harborpine.example", "Retail", "", ""],
    ],
  );
  await chooseFile(page, "Account.csv", accounts);
  // Ordo knows Data Loader's columns, so there's no offer to send them to the model.
  await expect(page.getByRole("heading", { name: "Columns" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Ordo doesn't know these columns" })).toHaveCount(0);
  await expect(previewRow(page, kestrel)).toContainText("To add");
  await page.getByRole("button", { name: "Import 2 records" }).click();
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeFocused();
  await expect(page.getByText("2 records added")).toBeVisible();
  await page.getByRole("link", { name: "Open the organizations" }).click();
  await page.getByRole("searchbox", { name: "Search organizations" }).fill(kestrel);
  await expect(page.getByRole("link", { name: kestrel })).toBeVisible();

  const deal = unique("Import fleet tracking");
  const opportunities = dataLoader(
    ["ID", "NAME", "STAGENAME", "AMOUNT", "PROBABILITY", "CLOSEDATE", "ACCOUNTID", "ACCOUNT.NAME"],
    [["0065g1", deal, "Proposal/Price Quote", "24000.00", "75", "2027-02-15", "0015g00000A1", kestrel]],
  );
  await chooseFile(page, "Opportunity.csv", opportunities);
  await expect(previewRow(page, deal)).toContainText(kestrel);
  await page.getByRole("button", { name: "Import 1 record" }).click();
  await expect(page.getByText("1 record added")).toBeVisible();
  await page.goto("/pipeline");
  const card = page.locator('section[data-stage="proposal"]').getByTestId("deal-card").filter({ hasText: deal });
  await expect(card).toBeVisible();
  await expect(card).toContainText("$24,000");

  // The same file again adds nothing: the deal is already in Ordo.
  await chooseFile(page, "Opportunity.csv", opportunities);
  await expect(previewRow(page, deal)).toContainText("Already in Ordo");
  await expect(page.getByRole("button", { name: "Import 0 records" })).toBeDisabled();
});

test("a pasted table with columns Ordo doesn't know, mapped by the model", async ({ page }) => {
  const person = unique("Mira Okafor");
  const org = unique("Import Yapı");
  await page.goto("/import");
  await page.getByRole("radio", { name: "Paste the rows" }).click();
  await page.getByLabel("Rows to import").fill(`Firma\tYetkili\tTel\tE-posta adresi\n${org}\t${person}\t555 0101\t${person.replace(/\W+/g, ".").toLowerCase()}@example.com\n`);
  await page.getByRole("button", { name: "Read the data" }).click();
  await expect(page.getByRole("heading", { name: "Ordo doesn't know these columns" })).toBeFocused();
  await page.getByRole("button", { name: "Work out the columns" }).click();
  await expect(page.getByRole("heading", { name: "Columns" })).toBeFocused();
  await expect(page.getByLabel("Kind of record")).toHaveValue("contacts");
  await expect(page.getByLabel("Yetkili")).toHaveValue("name");
  // The organization isn't in Ordo, so the contact is added without one, and the preview says so.
  await expect(previewRow(page, person)).toContainText("Organization not found, added without one");
  await page.getByRole("button", { name: "Import 1 record" }).click();
  await expect(page.getByText("1 record added")).toBeVisible();
  await page.getByRole("link", { name: person }).click();
  await expect(page.getByRole("heading", { level: 1, name: person })).toBeVisible();
});

test("Read the data keeps its focus after a refusal, and a Product2 export is never offered to the model", async ({ page }) => {
  await page.goto("/import");
  await page.getByRole("radio", { name: "Paste the rows" }).click();
  await page.getByLabel("Rows to import").fill("Name,Website\n");
  // By keyboard: a button disabled while it worked would leave focus on the page in Chrome.
  await page.getByRole("button", { name: "Read the data" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("There are no rows under the column names.");
  await expect(page.getByRole("button", { name: "Read the data" })).toBeFocused();

  // Name and Description are an Account's too, but ProductCode and Family make it a Product2
  // export: products, with the hint, and its data never offered to the model.
  const product2 = dataLoader(
    ["ID", "NAME", "DESCRIPTION", "PRODUCTCODE", "FAMILY"],
    [["01t5g1", unique("Import kit"), "A kit", "K-1", "Hardware"]],
  );
  await chooseFile(page, "Product2.csv", product2);
  await expect(page.getByRole("heading", { name: "Columns" })).toBeFocused();
  await expect(page.getByLabel("Kind of record")).toHaveValue("products");
  await expect(page.getByText(/Export PricebookEntry/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ordo doesn't know these columns" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Import 0 records" })).toBeDisabled();
});

test("mapping by hand sends nothing to the model", async ({ page }) => {
  const plans: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/import/plan")) plans.push(r.url());
  });
  const org = unique("Import Hand");
  await page.goto("/import");
  await page.getByRole("radio", { name: "Paste the rows" }).click();
  await page.getByLabel("Rows to import").fill(`Firma,Adres\n${org},Kadıköy\n`);
  await page.getByRole("button", { name: "Read the data" }).click();
  await page.getByRole("button", { name: "Map the columns myself" }).click();
  await expect(page.getByRole("heading", { name: "Columns" })).toBeFocused();
  await page.getByLabel("Kind of record").selectOption("organizations");
  await page.getByLabel("Firma").selectOption("name");
  await expect(previewRow(page, org)).toContainText("To add");
  await page.getByRole("button", { name: "Import 1 record" }).click();
  await expect(page.getByText("1 record added")).toBeVisible();
  expect(plans).toEqual([]);
});
