import type { Page } from "@playwright/test";
import {
  apiPost,
  authHeaders,
  chooseTheme,
  expect,
  reseed,
  signInAsLale,
  test,
  unique,
} from "./fixtures";

test.beforeAll(() => reseed());

type Focused = {
  tag: string;
  text: string;
  label: string | null;
  ring: boolean;
};

async function focused(page: Page): Promise<Focused> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const style = getComputedStyle(el);
    const ring =
      style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
    const label =
      el.getAttribute("aria-label") ??
      (el as HTMLInputElement).labels?.[0]?.textContent?.trim() ??
      null;
    return {
      tag: el.tagName,
      text: (el.textContent ?? "").trim().slice(0, 60),
      label,
      ring,
    };
  });
}

/** Press Tab until the focused element matches, without the mouse. */
async function tabTo(page: Page, match: (f: Focused) => boolean, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const f = await focused(page);
    if (match(f)) return f;
  }
  throw new Error("Couldn't reach the element with Tab");
}

// One test per screen and theme, so each stays well inside the 30-second test limit.
/** More than any page has; past it, the walk fails rather than going on. */
const MAX_TAB_STOPS = 200;

const screens = [
  "/",
  "/pipeline",
  "/deals",
  "/contacts",
  "/contacts/1",
  "/organizations",
  "/deals/:deal",
  "/organizations/1",
  "/products",
  "/products/1",
  "/quotes",
  "/quotes/10",
  "/bills",
  "/bills/1",
  "/invoices",
  "/invoices/new",
  "/invoices/1",
  "/accounting/profit-and-loss",
  "/accounting/balance-sheet",
  "/accounting/journal",
  "/accounting/aged-balances",
  "/accounting/accounts/cash",
  "/settings/company",
  "/import",
];

// The screens that draw a chart. The Balance sheet was left out of this list (its review, 30 Dec
// 2026), so each screen above that isn't in it is checked to draw none.
const CHART_SCREENS = [
  "/",
  "/accounting/profit-and-loss",
  "/accounting/balance-sheet",
  "/accounting/aged-balances",
  "/accounting/accounts/cash",
];

for (const mode of ["light", "dark"])
  for (const screen of screens) {
    test(`Tab reaches every control on ${screen}, each with a visible focus ring (${mode} mode)`, async ({
      page,
    }) => {
      if (mode === "dark") {
        await page.goto("/");
        await chooseTheme(page, "Dark");
      }
      const deal = (
        await (
          await page.request.get("http://127.0.0.1:8001/api/deals", {
            headers: authHeaders(),
          })
        ).json()
      )[0];
      {
        const path = screen.replace(":deal", String(deal.id));
        await page.goto(path);
        await expect(page.locator("main h1")).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
        await page.waitForTimeout(300);
        await page.locator("body").focus();
        await page.keyboard.press("Tab");
        expect((await focused(page)).text, `first stop on ${path}`).toBe(
          "Skip to content",
        );
        // The walk goes to the end of the page, where focus leaves it (BODY) or comes back round
        // to the skip link, not a fixed number of stops: a new control near the end of a page
        // fell outside the old 25 (REVIEW.md, the books' M3).
        let round = false;
        for (let i = 0; i < MAX_TAB_STOPS && !round; i++) {
          await page.keyboard.press("Tab");
          const f = await focused(page);
          round = f.tag === "BODY" || f.text === "Skip to content";
          if (!round)
            expect(
              f.ring,
              `focus ring on ${path}: ${f.tag} "${f.label ?? f.text}"`,
            ).toBe(true);
        }
        expect(round, `${path}: ${MAX_TAB_STOPS} Tab stops without reaching the end`).toBe(true);
        // A screen that draws a chart is in CHART_SCREENS, so the walk below covers it.
        if (!CHART_SCREENS.includes(screen))
          await expect(
            page.locator(".recharts-surface"),
            `${path} draws a chart: add it to CHART_SCREENS`,
          ).toHaveCount(0);
      }
    });
  }

// A chart is aria-hidden and has no Tab stop (interface.md). In Chrome, Tab stopped on recharts'
// layers, which a portal gives focus listeners (REVIEW.md, Profit and loss's U1).
for (const screen of CHART_SCREENS)
  test(`Tab never stops inside a chart on ${screen}`, async ({ page }) => {
    await page.goto(screen);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.locator(".recharts-surface").first()).toBeVisible();
    await page.locator("body").focus();
    for (let i = 0; i < 150; i++) {
      await page.keyboard.press("Tab");
      const stop = await page.evaluate(() => {
        const el = document.activeElement;
        return {
          body: !el || el === document.body,
          hidden: !!el?.closest('[aria-hidden="true"]'),
          name: `${el?.tagName} ${el?.getAttribute("class") ?? ""}`,
        };
      });
      if (stop.body) return;
      expect(stop.hidden, `a Tab stop inside a hidden chart: ${stop.name}`).toBe(false);
    }
    throw new Error("Tab never came back to the page");
  });

for (const mode of ["light", "dark"])
  test(`Tab reaches every control on the setup screen, each with a visible focus ring (${mode} mode)`, async ({
    page,
  }) => {
    if (mode === "dark") {
      await page.goto("/");
      await chooseTheme(page, "Dark");
    }
    await signInAsLale(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "Set up your company" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
    await expect(page.getByLabel("Company name")).toBeFocused();
    const stops: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      const f = await focused(page);
      if (f.tag === "BODY") break;
      expect(
        f.ring,
        `focus ring on the setup screen: ${f.tag} "${f.label ?? f.text}"`,
      ).toBe(true);
      stops.push(f.text);
    }
    expect(stops.slice(0, 2)).toEqual(["Create company", "Sign out"]);
  });

test("removing a member by keyboard moves focus to the member before it", async ({
  page,
}) => {
  const added = await apiPost<{ email: string }>(page, "/company/members", {
    email: `${unique("kb").replace(" ", "-")}@ordo.example`,
  });
  await page.goto("/settings/company");
  await expect(
    page.getByRole("heading", { level: 1, name: "Company settings" }),
  ).toBeVisible();
  const remove = page.getByRole("button", { name: `Remove ${added.email}` });
  await remove.focus();
  await page.keyboard.press("Enter");
  const ask = page.getByRole("alertdialog", { name: `Remove ${added.email}?` });
  await expect(ask).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(ask.getByRole("button", { name: "Remove" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Member removed")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remove sam@ordo.local" }),
  ).toBeFocused();
});

test("Copilot opens, answers and closes with the keyboard alone, each control with a focus ring", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Dashboard" }),
  ).toBeVisible();
  await page.locator("body").focus();
  const button = await tabTo(
    page,
    (f) => f.tag === "BUTTON" && f.text === "Copilot",
  );
  expect(button.ring, "focus ring on the Copilot button").toBe(true);
  await page.keyboard.press("Enter");
  const panel = page.getByRole("complementary", { name: "Copilot" });
  const box = panel.getByRole("textbox", { name: "Ask Copilot" });
  await expect(box).toBeFocused();
  await page.keyboard.type("Which deals closed this month?");
  await page.keyboard.press("Enter");
  await expect(panel.getByText(/deals closed this month\.$/)).toBeVisible();
  // Every control in the panel is reached with Tab and shows its ring.
  await page.getByRole("button", { name: "New conversation" }).focus();
  for (let i = 0; i < 6; i++) {
    const f = await focused(page);
    if (f.tag === "BODY") break;
    expect(
      f.ring,
      `focus ring in the panel: ${f.tag} "${f.label ?? f.text}"`,
    ).toBe(true);
    await page.keyboard.press("Tab");
  }
  // Esc from inside the panel closes it.
  await box.focus();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Copilot", exact: true }),
  ).toBeFocused();
});

test("a Copilot card is answered with the keyboard, and focus stays on the card", async ({
  page,
}) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", {
    name: unique("Keys Co"),
  });
  const deal = await apiPost<{ id: number; name: string }>(page, "/deals", {
    name: unique("Keys deal"),
    organization_id: org.id,
    stage: "qualified",
    value_cents: 100000,
    probability: 30,
    close_date: "2027-01-20",
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Dashboard" }),
  ).toBeVisible();
  await page.locator("body").focus();
  await tabTo(page, (f) => f.tag === "BUTTON" && f.text === "Copilot");
  await page.keyboard.press("Enter");
  const panel = page.getByRole("complementary", { name: "Copilot" });
  for (const [answer, done] of [
    ["Cancel", "Cancelled"],
    ["Confirm", "Confirmed"],
  ]) {
    await page.keyboard.type(`Move ${deal.name} to Negotiation`);
    await page.keyboard.press("Enter");
    const heading = panel
      .getByRole("heading", { name: "Move this deal?" })
      .last();
    await expect(heading).toBeFocused();
    // Tab from the heading: Confirm, then Cancel.
    await page.keyboard.press("Tab");
    if (answer === "Cancel") await page.keyboard.press("Tab");
    expect((await focused(page)).text).toBe(answer);
    expect((await focused(page)).ring).toBe(true);
    await page.keyboard.press("Enter");
    await expect(panel.getByText(done).last()).toBeVisible();
    await expect(heading).toBeFocused();
    await panel.getByRole("textbox", { name: "Ask Copilot" }).focus();
  }
  await expect(panel.getByText("It's in Negotiation now.")).toBeVisible();
});

test("the skip link jumps to the content, and a route change moves focus to the heading", async ({
  page,
}) => {
  await page.goto("/");
  // The sign-in gate shows "Loading…" until it knows who is signed in; the skip link comes with the app.
  await expect(
    page.getByRole("heading", { level: 1, name: "Dashboard" }),
  ).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await expect(page).toHaveURL(/\/$/);
  await page.locator("body").focus();
  await tabTo(page, (f) => f.text === "Contacts" && f.tag === "A");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { level: 1, name: "Contacts" }),
  ).toBeFocused();
});

test("create a deal with the keyboard alone, and focus returns to the button", async ({
  page,
}) => {
  const name = unique("Keyboard deal");
  await page.goto("/deals");
  // Tab only once the page has loaded: on a slow machine the presses outrun it.
  await expect(page.getByRole("button", { name: "New deal" })).toBeVisible();
  await page.locator("body").focus();
  await tabTo(page, (f) => f.text === "New deal");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press("Tab");
  await page.keyboard.type("Corbel");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(dialog.getByLabel("Organization")).toHaveValue(
    "Corbel Packaging",
  );
  await page.keyboard.press("Tab"); // main contact
  await page.keyboard.press("Tab"); // stage
  await page.keyboard.press("ArrowDown"); // Qualified
  await expect(dialog.getByLabel("Stage")).toHaveValue("qualified");
  await page.keyboard.press("Tab"); // close date
  await expect(dialog.getByLabel("Close date")).toBeFocused();
  // Chrome's date field moves between its own parts while typing, so the value is set directly.
  await dialog.getByLabel("Close date").fill("2026-12-15");
  await dialog.getByLabel("Close date").focus();
  // A date field takes one Tab per part (month, day, year).
  await tabTo(page, (f) => (f.label ?? "").startsWith("Value"), 6);
  await page.keyboard.type("4200");
  await page.keyboard.press("Tab"); // probability
  await expect(dialog.getByLabel("Probability")).toHaveValue("30");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "New deal" })).toBeFocused();
  await page.getByRole("searchbox", { name: "Search deals" }).fill(name);
  await expect(page.locator("tbody tr")).toContainText("15 Dec 2026");
});

test("move a pipeline card across and within columns with the keyboard", async ({
  page,
}) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", {
    name: unique("Key Co"),
  });
  const deal = await apiPost<{ id: number; name: string }>(page, "/deals", {
    name: unique("Key card"),
    organization_id: org.id,
    stage: "new",
    value_cents: 100000,
    probability: 10,
    close_date: "2027-01-15",
  });
  await page.goto("/pipeline");
  await expect(
    page.getByTestId("deal-card").filter({ hasText: deal.name }),
  ).toBeVisible();
  await page.locator("body").focus();
  await tabTo(page, (f) => (f.label ?? "").startsWith(deal.name));
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  const qualified = page
    .locator('section[data-stage="qualified"]')
    .getByTestId("deal-card");
  await expect(qualified.filter({ hasText: deal.name })).toBeVisible();
  await expect(
    page.getByTestId("deal-card").filter({ hasText: deal.name }),
  ).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await expect
    .poll(async () =>
      (await qualified.allTextContents()).findIndex((t) =>
        t.includes(deal.name),
      ),
    )
    .toBe(1);
});

test("log an activity and tick its follow-up done with the keyboard", async ({
  page,
}) => {
  const org = await apiPost<{ id: number }>(page, "/organizations", {
    name: unique("Log Co"),
  });
  const deal = await apiPost<{ id: number }>(page, "/deals", {
    name: unique("Log deal"),
    organization_id: org.id,
    stage: "new",
    value_cents: 100000,
    probability: 10,
    close_date: "2027-01-15",
  });
  await page.goto(`/deals/${deal.id}`);
  await expect(
    page.getByRole("button", { name: "Log activity" }),
  ).toBeVisible();
  await page.locator("body").focus();
  await tabTo(page, (f) => f.text === "Log activity");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Log activity" });
  await expect(dialog.getByRole("radio", { name: "Note" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("radio", { name: "Call" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Tab");
  await page.keyboard.type("Asked for the delivery schedule");
  await tabTo(page, (f) => (f.label ?? "").startsWith("Follow-up date"), 15);
  await dialog.getByLabel("Follow-up date").fill("2026-11-25");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Log activity" }),
  ).toBeFocused();

  await tabTo(page, (f) =>
    (f.label ?? "").startsWith('Mark "Asked for the delivery schedule"'),
  );
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("checkbox", {
      name: 'Mark "Asked for the delivery schedule" done',
    }),
  ).toBeChecked();
  await expect(page.getByText(/^Done ·/)).toBeVisible();
});

test("delete through the confirm dialog with the keyboard; focus goes to the next row", async ({
  page,
}) => {
  const tag = unique("Delkey");
  const a = await apiPost<{ name: string }>(page, "/contacts", {
    name: `${tag} A`,
  });
  const b = await apiPost<{ name: string }>(page, "/contacts", {
    name: `${tag} B`,
  });
  await page.goto(`/contacts?q=${encodeURIComponent(tag)}`);
  await expect(page.getByLabel(`Actions for ${a.name}`)).toBeVisible();
  await page.locator("body").focus();
  await tabTo(page, (f) => f.label === `Actions for ${a.name}`);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const confirm = page.getByRole("alertdialog", { name: `Delete ${a.name}?` });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(confirm.getByRole("button", { name: "Delete" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(confirm).toBeHidden();
  await expect(page.getByRole("link", { name: b.name })).toBeFocused();
});

// Cancel and Esc in a row's delete dialog, in a real browser. The race that left focus on the page
// here (the dialog opening before the menu had given focus back) is checked in DataTable.test.tsx,
// as it didn't show in this suite's runs.
for (const [path, key] of [
  ["/products", "Escape"],
  ["/bills", "Escape"],
  ["/products", "Cancel"],
  ["/bills", "Cancel"],
] as const) {
  test(`on ${path}, ${key} in a row's delete dialog sends focus back to the row's actions`, async ({
    page,
  }) => {
    await page.goto(path);
    const actions = page.getByRole("button", { name: /^Actions for / }).first();
    await expect(actions).toBeVisible();
    const label = await actions.getAttribute("aria-label");
    await page.locator("body").focus();
    await tabTo(page, (f) => f.label === label);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Edit" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const confirm = page.getByRole("alertdialog");
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press(key === "Escape" ? "Escape" : "Enter");
    await expect(confirm).toBeHidden();
    await expect(page.getByRole("button", { name: label ?? "" })).toBeFocused();
  });
}

/** Press Shift+Tab until the focused element matches. */
async function tabBackTo(page: Page, match: (f: Focused) => boolean, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Shift+Tab");
    const f = await focused(page);
    if (match(f)) return f;
  }
  throw new Error("Couldn't reach the element with Shift+Tab");
}

test("make a quote, change its lines and mark it as sent with the keyboard alone", async ({
  page,
}) => {
  await page.goto("/quotes/new");
  await expect(page.getByTitle("PDF preview")).toBeVisible({ timeout: 20_000 });
  await page.locator("body").focus();
  await tabTo(page, (f) => (f.label ?? "").startsWith("Organization"));
  await page.keyboard.type("Northgate");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel(/^Organization/)).toHaveValue(
    "Northgate Supply",
  );
  await tabTo(page, (f) => (f.label ?? "").startsWith("Product"));
  await page.keyboard.type("Steel shelving");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel(/^Description/)).toHaveValue(
    "Steel shelving bay, 2 m",
  );

  // Add a line, then remove it: focus moves to the line left in its place.
  await tabTo(page, (f) => f.text === "Add line");
  await page.keyboard.press("Enter");
  const second = page.getByRole("group", { name: "Line 2" });
  await expect(second).toBeVisible();
  await tabBackTo(page, (f) => f.label === "Remove line 2");
  await page.keyboard.press("Enter");
  await expect(second).toBeHidden();
  await expect(page.getByLabel(/^Description/)).toBeFocused();

  await tabBackTo(page, (f) => f.text === "Save quote");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/quotes\/\d+$/);
  await expect(page.locator("main h1")).toBeFocused();

  // Mark as sent goes with the draft status: focus lands on the heading, which says Sent.
  await tabTo(page, (f) => f.text === "Mark as sent");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Quote marked as sent")).toBeVisible();
  await expect(page.locator("main h1")).toBeFocused();
  await expect(page.locator("main h1")).toContainText("Sent");
});

test("the skip link on a page with a leave guard moves focus without changing the address", async ({
  page,
}) => {
  const warnings: string[] = [];
  page.on("console", (m) => m.type() === "warning" && warnings.push(m.text()));
  await page.goto("/quotes/10");
  // The first quote page a fresh server draws loads the PDF code, which can take a while.
  await expect(page.locator("main h1")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Skip to content" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await expect(page).toHaveURL(/\/quotes\/10$/);
  expect(warnings.filter((w) => w.includes("blocker"))).toEqual([]);
});
