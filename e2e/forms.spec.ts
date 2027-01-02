import { API, expect, reseed, test, unique } from "./fixtures";

test.beforeAll(() => reseed());

test("invalid input shows messages by the fields, saves nothing, and focuses the first invalid field", async ({ page, request }) => {
  const before = ((await (await request.get(`${API}/deals`)).json()) as unknown[]).length;
  await page.goto("/deals");
  await page.getByRole("button", { name: "New deal" }).click();
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await dialog.getByLabel("Value").fill("12.345");
  await dialog.getByLabel("Probability").fill("150");
  const save = dialog.getByRole("button", { name: "Save" });
  await expect(save).toBeEnabled();
  await save.click();

  await expect(dialog.getByText("Enter a name")).toBeVisible();
  await expect(dialog.getByText("Choose an organization", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Enter an amount of $0 or more")).toBeVisible();
  await expect(dialog.getByText("Enter a whole number from 0 to 100")).toBeVisible();
  await expect(dialog.getByText("Choose a close date")).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveText("5 fields need fixing.");
  await expect(dialog.getByLabel("Name")).toBeFocused();
  // Pressing Enter in a field does the same: nothing is saved.
  await dialog.getByLabel("Value").press("Enter");
  await expect(dialog).toBeVisible();
  expect(((await (await request.get(`${API}/deals`)).json()) as unknown[]).length).toBe(before);

  // Messages clear as the fields are fixed.
  await dialog.getByLabel("Name").fill("Fixed name");
  await expect(dialog.getByText("Enter a name")).toBeHidden();
});

test("the first press of Save on an untouched form shows every message, not only the focused field's", async ({ page, request }) => {
  const before = ((await (await request.get(`${API}/deals`)).json()) as unknown[]).length;
  await page.goto("/deals");
  await page.getByRole("button", { name: "New deal" }).click();
  const dialog = page.getByRole("dialog", { name: "New deal" });
  // Name holds the focus, as the dialog opens. Pressing Save with the mouse takes it away (mouse down),
  // which shows Name's message; if that moves Save, the press is lost and nothing else is shown.
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(dialog.getByText("Enter a name")).toBeVisible();
  await expect(dialog.getByText("Choose an organization", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Choose a close date")).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveText("4 fields need fixing.");
  await expect(dialog.getByLabel("Name")).toBeFocused();
  expect(((await (await request.get(`${API}/deals`)).json()) as unknown[]).length).toBe(before);
});

test("the API refuses invalid data sent directly", async ({ request }) => {
  const res = await request.post(`${API}/contacts`, { data: { name: " ", email: "nope", phone: "call me" } });
  expect(res.status()).toBe(422);
  const body = await res.json();
  expect(body.error.code).toBe("validation_error");
  expect(body.error.fields).toEqual({ name: "Enter a name", email: "Enter a valid email address", phone: "Use only digits, spaces and + - ( )" });
});

test("a duplicate organization name shows the server's message on the field, keeping what was typed", async ({ page }) => {
  await page.goto("/organizations");
  await page.getByRole("button", { name: "New organization" }).click();
  const dialog = page.getByRole("dialog", { name: "New organization" });
  await dialog.getByLabel("Name").fill("  northgate   SUPPLY ");
  await dialog.getByLabel("Notes").fill("Typed notes stay");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("An organization with this name already exists")).toBeVisible();
  await expect(dialog.getByLabel("Notes")).toHaveValue("Typed notes stay");
  await expect(dialog.getByLabel("Name")).toBeFocused();
});

test("closing a form with changes asks first: Cancel, the close button, Esc and clicking outside", async ({ page }) => {
  await page.goto("/contacts");
  const open = async () => {
    await page.getByRole("button", { name: "New contact" }).click();
    await page.getByRole("dialog", { name: "New contact" }).getByLabel("Name").fill("Half typed");
  };
  const ask = page.getByRole("alertdialog", { name: "Discard changes?" });
  await open();

  for (const close of [
    () => page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click(),
    () => page.getByRole("dialog").getByRole("button", { name: "Close" }).click(),
    () => page.keyboard.press("Escape"),
    () => page.mouse.click(10, 10),
  ]) {
    await close();
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: "Keep editing" }).click();
    await expect(page.getByRole("dialog", { name: "New contact" }).getByLabel("Name")).toHaveValue("Half typed");
  }
  await page.keyboard.press("Escape");
  await ask.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("dialog", { name: "New contact" })).toBeHidden();
  // Focus goes back to the button that opened the form.
  await expect(page.getByRole("button", { name: "New contact" })).toBeFocused();
});

test("leaving the page with unsaved changes asks first", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Organizations" }).click();
  await page.getByRole("button", { name: "New organization" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(unique("Unsaved"));
  await page.goBack();
  const ask = page.getByRole("alertdialog", { name: "Discard changes?" });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(page).toHaveURL(/\/organizations$/);
  // React Router is still undoing the first blocked Back for a moment; a person can't be this quick.
  await page.waitForTimeout(300);
  await page.goBack();
  await ask.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
});

test("refreshing or closing the tab with unsaved changes uses the browser's own question", async ({ page }) => {
  await page.goto("/organizations");
  await page.getByRole("button", { name: "New organization" }).click();
  // Chrome only asks after a real user gesture on the page.
  await page.getByRole("dialog").getByLabel("Name").click();
  await page.keyboard.type(unique("Unsaved"));
  const asked = new Promise<string>((resolve) =>
    page.once("dialog", async (d) => {
      const type = d.type();
      await d.dismiss();
      resolve(type);
    }),
  );
  await page.close({ runBeforeUnload: true });
  expect(await asked).toBe("beforeunload");
});
