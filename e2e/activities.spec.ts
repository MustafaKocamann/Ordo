import { apiPost, expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

async function setupDeal(page: import("@playwright/test").Page) {
  const org = await apiPost<{ id: number; name: string }>(page, "/organizations", { name: unique("Timeline Co") });
  const contact = await apiPost<{ id: number; name: string }>(page, "/contacts", { name: unique("Tia Timeline"), organization_id: org.id });
  const deal = await apiPost<{ id: number; name: string }>(page, "/deals", {
    name: unique("Timeline deal"), organization_id: org.id, contact_id: contact.id, stage: "new", value_cents: 250000, probability: 10, close_date: "2026-12-20",
  });
  return { org, contact, deal };
}

test("log a note, a call and an email on a deal, newest first, and see the one linked to both on the contact too", async ({ page }) => {
  const { contact, deal } = await setupDeal(page);
  await page.goto(`/deals/${deal.id}`);
  const timeline = page.getByRole("region", { name: "Timeline" });
  await expect(timeline.getByText("Nothing logged yet.")).toBeVisible();

  for (const [kind, text, when] of [
    ["Note", "Prefers deliveries before 10am", "2026-11-10T09:00"],
    ["Call", "Talked about volume pricing", "2026-11-12T09:00"],
    ["Email", "Sent the revised quote", "2026-11-14T09:00"],
  ] as const) {
    await timeline.getByRole("button", { name: "Log activity" }).click();
    const dialog = page.getByRole("dialog", { name: "Log activity" });
    await dialog.getByRole("radio", { name: kind }).click();
    await dialog.getByLabel("Description").fill(text);
    await dialog.getByLabel("When it happened").fill(when);
    if (kind === "Note") {
      // The main contact is preselected; a note linked to the deal only.
      await dialog.getByLabel("Contact").click();
      await dialog.getByRole("option", { name: "No contact" }).click();
    }
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  }

  const items = timeline.getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("Sent the revised quote");
  await expect(items.nth(2)).toContainText("Prefers deliveries before 10am");

  await page.goto(`/contacts/${contact.id}`);
  const contactTimeline = page.getByRole("region", { name: "Timeline" });
  await expect(contactTimeline.getByRole("listitem")).toHaveCount(2);
  await expect(contactTimeline).toContainText("Sent the revised quote");
  await expect(contactTimeline).toContainText(deal.name);
  await expect(contactTimeline).not.toContainText("Prefers deliveries before 10am");
});

test("a stage change appears in the timeline, without edit or delete", async ({ page }) => {
  const { deal } = await setupDeal(page);
  await page.goto(`/deals/${deal.id}`);
  await page.getByLabel("Move to stage").selectOption("qualified");
  const timeline = page.getByRole("region", { name: "Timeline" });
  const entry = timeline.getByRole("listitem").filter({ hasText: "Moved from New to Qualified" });
  await expect(entry).toBeVisible();
  await expect(entry.getByRole("button")).toHaveCount(0);
});

test("edit and delete an activity", async ({ page }) => {
  const { deal } = await setupDeal(page);
  await apiPost(page, "/activities", { kind: "call", description: "First call", happened_at: "2026-11-15T10:00", deal_id: deal.id });
  await page.goto(`/deals/${deal.id}`);
  const timeline = page.getByRole("region", { name: "Timeline" });
  await timeline.getByRole("button", { name: 'Edit "First call"' }).click();
  const dialog = page.getByRole("dialog", { name: "Edit activity" });
  await dialog.getByLabel("Description").fill("First call, went well");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(timeline).toContainText("First call, went well");

  await timeline.getByRole("button", { name: 'Delete "First call, went well"' }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(timeline.getByText("Nothing logged yet.")).toBeVisible();
});

test("a follow-up can be ticked done and unticked in the timeline", async ({ page }) => {
  const { deal } = await setupDeal(page);
  await page.goto(`/deals/${deal.id}`);
  const timeline = page.getByRole("region", { name: "Timeline" });
  await timeline.getByRole("button", { name: "Log activity" }).click();
  const dialog = page.getByRole("dialog", { name: "Log activity" });
  await dialog.getByLabel("Description").fill("Chase the signed contract");
  await dialog.getByLabel("Follow-up date").fill("2026-11-20");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const box = timeline.getByRole("checkbox", { name: 'Mark "Chase the signed contract" done' });
  await expect(box).not.toBeChecked();
  await box.check();
  await expect(timeline.getByText(/^Done ·/)).toBeVisible();
  await box.uncheck();
  await expect(timeline.getByText(/Fri 20 Nov/)).toBeVisible();
});

test("a contact with no organization can only log against itself", async ({ page }) => {
  const lone = await apiPost<{ id: number }>(page, "/contacts", { name: unique("Lone Buyer") });
  await page.goto(`/contacts/${lone.id}`);
  await page.getByRole("button", { name: "Log activity" }).click();
  const dialog = page.getByRole("dialog", { name: "Log activity" });
  await expect(dialog.getByText("This contact has no organization, so it can't be linked to a deal.")).toBeVisible();
  await dialog.getByLabel("Description").fill("Met at the trade show");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("region", { name: "Timeline" })).toContainText("Met at the trade show");
});
