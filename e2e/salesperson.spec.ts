// The salesperson ideas built on 19 Nov 2026 (docs/STATUS.md): next step and quiet deals on the
// pipeline and the deal page, reaching the main contact, repeat order, and / to search.
import { apiPost, expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

type Rec = { id: number };

async function customer(page: Parameters<typeof apiPost>[0]) {
  const org = await apiPost<Rec>(page, "/organizations", { name: unique("Harbor Metals") });
  const contact = await apiPost<Rec>(page, "/contacts", { name: unique("Rosa Lind"), email: `rosa${Date.now()}@harbor.example`, phone: "+1 555 010 4477", organization_id: org.id });
  return { org, contact };
}

test("a pipeline card shows the deal's next step and when it has gone quiet", async ({ page }) => {
  const { org, contact } = await customer(page);
  const busy = await apiPost<Rec>(page, "/deals", { name: unique("Busy order"), organization_id: org.id, contact_id: contact.id, stage: "proposal", value_cents: 500000, probability: 60, close_date: "2026-12-20" });
  // Last touched on 20 Oct, with a follow-up still to do on 25 Nov.
  await apiPost(page, "/activities", { kind: "call", description: "Sent the quote", happened_at: "2026-10-20T10:00", deal_id: busy.id, follow_up_date: "2026-11-25" });
  const bare = await apiPost<Rec>(page, "/deals", { name: unique("Bare order"), organization_id: org.id, stage: "new", value_cents: 10000, probability: 10, close_date: "2026-12-20" });

  await page.goto("/pipeline");
  const busyCard = page.locator(`[data-testid=deal-card][data-deal-id="${busy.id}"]`).getByTestId("card-next-step");
  await expect(busyCard).toContainText("Next step");
  await expect(busyCard).toContainText("Wed 25 Nov");
  await expect(busyCard).toContainText("29 days quiet");
  const bareCard = page.locator(`[data-testid=deal-card][data-deal-id="${bare.id}"]`).getByTestId("card-next-step");
  await expect(bareCard).toHaveText("No next step");

  // The new line fits the card: no column scrolls sideways, and the page itself doesn't scroll.
  const overflow = await page.evaluate(() => ({
    page: document.documentElement.scrollHeight > document.documentElement.clientHeight,
    columns: [...document.querySelectorAll("ol")].filter((o) => o.scrollWidth > o.clientWidth).length,
  }));
  expect(overflow).toEqual({ page: false, columns: 0 });

  // Logging a call brings the deal back to life. Yesterday, so the time of day the tests run never makes it "future".
  await apiPost(page, "/activities", { kind: "call", description: "Checked in", happened_at: "2026-11-17T09:00", deal_id: busy.id });
  await page.reload();
  await expect(page.locator(`[data-testid=deal-card][data-deal-id="${busy.id}"]`).getByTestId("card-next-step")).not.toContainText("quiet");
});

test("the deal page shows the next step and how to reach the main contact", async ({ page }) => {
  const { org, contact } = await customer(page);
  const deal = await apiPost<Rec>(page, "/deals", { name: unique("Copper order"), organization_id: org.id, contact_id: contact.id, stage: "qualified", value_cents: 250000, probability: 30, close_date: "2026-12-20" });
  await apiPost(page, "/activities", { kind: "note", description: "Asked for samples", happened_at: "2026-11-17T10:00", deal_id: deal.id, follow_up_date: "2026-11-20" });

  await page.goto(`/deals/${deal.id}`);
  await expect(page.getByTestId("deal-next-step")).toContainText("Fri 20 Nov");
  await expect(page.getByRole("link", { name: /@harbor\.example/ })).toHaveAttribute("href", /^mailto:rosa\d+@harbor\.example$/);
  await expect(page.getByRole("link", { name: "+1 555 010 4477" })).toHaveAttribute("href", "tel:+1 555 010 4477");

  await page.goto(`/contacts/${contact.id}`);
  await expect(page.getByRole("link", { name: "+1 555 010 4477" })).toHaveAttribute("href", "tel:+1 555 010 4477");
});

test("repeat order starts a new deal for the same customer, at New, closing in 30 days", async ({ page }) => {
  const { org, contact } = await customer(page);
  const name = unique("Pallet wrap");
  const won = await apiPost<Rec>(page, "/deals", { name, organization_id: org.id, contact_id: contact.id, stage: "won", value_cents: 1250050, probability: 100, close_date: "2026-11-02" });

  await page.goto(`/deals/${won.id}`);
  await page.getByRole("button", { name: "Repeat order" }).click();
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await expect(dialog.getByLabel("Name")).toHaveValue(name);
  await expect(dialog.getByLabel("Stage")).toHaveValue("new");
  await expect(dialog.getByLabel("Value")).toHaveValue("12500.50");
  await expect(dialog.getByLabel("Probability")).toHaveValue("10");
  await expect(dialog.getByLabel("Close date")).toHaveValue("2026-12-18");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await expect(page).not.toHaveURL(new RegExp(`/deals/${won.id}$`));
  await expect(page).toHaveURL(/\/deals\/\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(page.getByTestId("deal-next-step")).toHaveText("No next step");
});

test("/ puts the cursor in a list's search box", async ({ page }) => {
  await page.goto("/contacts");
  await expect(page.getByRole("table")).toBeVisible();
  await page.keyboard.press("/");
  await expect(page.getByRole("searchbox", { name: "Search contacts" })).toBeFocused();
  await page.keyboard.type("dana");
  await expect(page).toHaveURL(/q=dana/);
});
