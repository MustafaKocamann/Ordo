import { execFileSync } from "node:child_process";
import { API, authHeaders, expect, reseed, spareDbPath, startBackend, test, TODAY, unique } from "./fixtures";
import { ROOT } from "./global-setup";

test.beforeAll(() => reseed());

// The local token is good on any local backend: they all sign with the same local secret.
const asAyse = () => ({ headers: authHeaders() });

test("the app opens on the dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
});

// Chrome's translator swaps the page's text for its own elements. React then crashes when it
// adds or removes something next to that text (ticking a follow-up showed "Something went
// wrong on this page."), and text it updates stays stale on screen. So Ordo opts out.
test("the page tells the browser not to translate it", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("translate", "no");
  await expect(page.locator('meta[name="google"]')).toHaveAttribute("content", "notranslate");
});

test("sample data is on every list screen", async ({ page }) => {
  await page.goto("/organizations");
  await expect(page.getByRole("link", { name: "Northgate Supply" })).toBeVisible();
  await page.getByRole("link", { name: "Contacts" }).click();
  await expect(page.getByRole("radio", { name: /All 60/ })).toBeVisible();
});

test("an unknown address shows the not-found page", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go to the dashboard" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
});

test("changes survive a backend restart", async () => {
  const db = spareDbPath("restart");
  let backend = await startBackend(8003, db);
  const name = unique("Restart Supply");
  try {
    const res = await fetch(`${backend.url}/organizations`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ name }) });
    expect(res.status).toBe(201);
  } finally {
    await backend.stop();
  }
  backend = await startBackend(8003, db);
  try {
    const orgs = (await (await fetch(`${backend.url}/organizations`, asAyse())).json()) as { name: string }[];
    expect(orgs.map((o) => o.name)).toContain(name);
    expect(orgs).toHaveLength(21);
  } finally {
    await backend.stop();
  }
});

test("npm run seed brings back the sample data", async ({ request }) => {
  const orgs = (await (await request.get(`${API}/organizations`)).json()) as { id: number; name: string }[];
  const target = orgs.find((o) => o.name === "Northgate Supply")!;
  expect((await request.delete(`${API}/organizations/${target.id}`)).status()).toBe(204);
  await request.post(`${API}/organizations`, { data: { name: unique("Extra") } });
  reseed();
  const after = (await (await request.get(`${API}/organizations`)).json()) as { name: string }[];
  expect(after).toHaveLength(20);
  expect(after.map((o) => o.name)).toContain("Northgate Supply");
});

test("a backend stopped during its first start comes back with the full sample data", async () => {
  const db = spareDbPath("first-start");
  // Stop it while it is starting: either before or during the first start.
  const early = await startBackend(8004, db, false);
  await new Promise((r) => setTimeout(r, 1500));
  await early.stop();

  const backend = await startBackend(8004, db);
  try {
    const orgs = (await (await fetch(`${backend.url}/organizations`, asAyse())).json()) as unknown[];
    const contacts = (await (await fetch(`${backend.url}/contacts`, asAyse())).json()) as unknown[];
    expect(orgs).toHaveLength(20);
    expect(contacts).toHaveLength(60);
  } finally {
    await backend.stop();
  }
});

test("half-made tables from an unfinished first start are rebuilt", async () => {
  const db = spareDbPath("half-made");
  // Tables exist, with a stray row, but the first start never wrote its marker.
  execFileSync(
    "uv",
    ["run", "python", "-c", "from ordo import db; from ordo.companies import companies; from ordo.crm import tables; e = db.make_engine(db.settings.database_url()); c = e.connect(); t = c.begin(); db.metadata.create_all(c); c.execute(companies.insert().values(id=1, name='Half Co', created_at='x', updated_at='x')); c.execute(tables.organizations.insert().values(company_id=1, name='Half', name_key='half', created_at='x', updated_at='x')); t.commit()"],
    { cwd: ROOT, env: { ...process.env, ORDO_ENV: "test", ORDO_DB_PATH: db, ORDO_TODAY: TODAY }, stdio: "pipe" },
  );
  const backend = await startBackend(8005, db);
  try {
    const orgs = (await (await fetch(`${backend.url}/organizations`, asAyse())).json()) as { name: string }[];
    expect(orgs).toHaveLength(20);
    expect(orgs.map((o) => o.name)).not.toContain("Half");
  } finally {
    await backend.stop();
  }
});
