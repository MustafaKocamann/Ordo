// Signing in, in local mode: the gate on every address and on the API, and who added what.
import { API, apiPost, expect, reseed, signIn, test, unique } from "./fixtures";
import { SIGNED_OUT } from "./global-setup";

test.beforeAll(() => reseed());

test.describe("signed out", () => {
  test.use({ storageState: SIGNED_OUT });

  test("every address shows the sign-in screen, and the API refuses", async ({ page, playwright }) => {
    const asked: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/")) asked.push(new URL(req.url()).pathname);
    });
    for (const path of ["/", "/pipeline", "/deals/1", "/nowhere"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: "Sign in to Ordo" })).toBeVisible();
      await expect(page.getByLabel("Email")).toBeFocused();
      await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
    }
    expect(new Set(asked)).toEqual(new Set(["/api/health"]));

    const anonymous = await playwright.request.newContext();
    try {
      const res = await anonymous.get(`${API}/deals`);
      expect(res.status()).toBe(401);
      expect((await res.json()).error.code).toBe("unauthorized");
    } finally {
      await anonymous.dispose();
    }
  });

  test("a wrong password says so, keeps the email and clears the password", async ({ page }) => {
    await page.goto("/");
    await signIn(page, "ayse@ordo.local", "not-the-password");
    await expect(page.getByText("Wrong email or password.")).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue("ayse@ordo.local");
    await expect(page.getByLabel("Password")).toHaveValue("");
    await expect(page.getByLabel("Password")).toBeFocused();
  });

  test("signing in on a deal's address opens that deal", async ({ page, request }) => {
    const deal = (await (await request.get(`${API}/deals/1`)).json()) as { name: string };
    await page.goto("/deals/1");
    await signIn(page, "ayse@ordo.local");
    await expect(page.getByRole("heading", { level: 1, name: deal.name })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: deal.name })).toBeFocused();
    expect(new URL(page.url()).pathname).toBe("/deals/1");
  });

  test("what Sam adds shows Sam's email, since Sam has no name", async ({ page }) => {
    const name = unique("Sam's Supply");
    await page.goto("/organizations");
    await signIn(page, "sam@ordo.local");
    await page.getByRole("button", { name: "New organization" }).click();
    const dialog = page.getByRole("dialog", { name: "New organization" });
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole("searchbox", { name: "Search organizations" }).fill(name);
    await page.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByText(/^Added by sam@ordo\.local on \d+ \w+ \d{4}$/)).toBeVisible();
  });
});

test("an activity Ayşe logs shows Ayşe's name in the timeline", async ({ page }) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", { name: unique("Author Co") });
  const deal = await apiPost<{ id: number }>(page, "/deals", {
    name: unique("Author deal"), organization_id: org.id, stage: "new", value_cents: 100000, probability: 10, close_date: "2026-12-20",
  });
  await page.goto(`/deals/${deal.id}`);
  const timeline = page.getByRole("region", { name: "Timeline" });
  await timeline.getByRole("button", { name: "Log activity" }).click();
  const dialog = page.getByRole("dialog", { name: "Log activity" });
  await dialog.getByLabel("Description").fill("Asked about delivery dates");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const entry = timeline.getByRole("listitem").filter({ hasText: "Asked about delivery dates" });
  await expect(entry.getByText("Ayşe Demir")).toBeVisible();
});

test("signing out from the account menu shows the sign-in screen, and Back shows no data", async ({ page, request }) => {
  const deal = (await (await request.get(`${API}/deals/1`)).json()) as { name: string };
  await page.goto("/deals");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await page.goto("/deals/1");
  await expect(page.getByRole("heading", { level: 1, name: deal.name })).toBeVisible();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to Ordo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Account menu" })).toHaveCount(0);

  await page.goBack();
  expect(new URL(page.url()).pathname).toBe("/deals");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to Ordo" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await expect(page.getByText(deal.name)).toHaveCount(0);
});
