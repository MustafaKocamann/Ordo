import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import toolList from "../../../shared/copilot-tools.json";
import { BILLING_REPLIES, invoice, quoteWithLines } from "../billing/testing";
import { ACTIVITY, DASHBOARD, DEALS, fakeServer, STAGES, status } from "../crm/testing";
import { applyLanguage } from "../i18n";
import { MAX_ROWS, prepareCall, TOOLS, usd, type ReadCall, type Words } from "./tools";

const WORDS: Words = { stage: (key) => STAGES.find((s) => s.key === key)?.name ?? key };

afterEach(() => {
  vi.unstubAllGlobals();
  applyLanguage("en");
});

/** A call the model makes, which must be a reading one whose arguments fit. */
function call(name: string, args: object = {}): ReadCall {
  const ready = prepareCall(name, JSON.stringify(args));
  if (ready.kind !== "read") throw new Error(`${name} didn't get ready: ${JSON.stringify(ready)}`);
  return ready;
}

async function run(name: string, args: object = {}) {
  const ready = call(name, args);
  const result = await ready.run();
  return { result: result as Record<string, unknown>, line: ready.line(WORDS, result) };
}

/** The part of a JSON schema both sides must agree on: each argument's type and choices, and
 *  which are required. Descriptions live in the file only. */
const ARGUMENTS = z.object({
  properties: z
    .record(
      z.string(),
      z.object({ type: z.string().optional(), enum: z.array(z.string()).optional() }),
    )
    .optional(),
  required: z.array(z.string()).optional(),
});

function argumentsOf(schema: unknown) {
  const { properties = {}, required = [] } = ARGUMENTS.parse(schema);
  return {
    required: [...required].sort(),
    properties: Object.fromEntries(
      Object.entries(properties).map(([name, p]) => [name, { type: p.type, enum: p.enum }]),
    ),
  };
}

describe("the tool list", () => {
  it("names the same reading tools as shared/copilot-tools.json, with the same arguments", () => {
    const listed = toolList.tools.filter((tool) => tool.kind === "read");
    const here = Object.entries(TOOLS).filter(([, tool]) => tool.kind === "read");
    expect(here.map(([name]) => name).sort()).toEqual(listed.map((tool) => tool.name).sort());
    for (const tool of listed)
      expect(argumentsOf(z.toJSONSchema(TOOLS[tool.name].schema)), tool.name).toEqual(
        argumentsOf(tool.parameters),
      );
  });
});

describe("a call the model makes", () => {
  it("to an unknown tool runs nothing", () => {
    const requests = fakeServer();
    expect(prepareCall("delete_deal", '{"id": 101}')).toEqual({
      kind: "problem",
      problem: { error: "There is no tool named delete_deal. Use only the tools listed." },
    });
    expect(requests).toEqual([]);
  });

  it("whose arguments don't parse runs nothing", () => {
    const requests = fakeServer();
    expect(prepareCall("get_deal", "{id: 101")).toEqual({
      kind: "problem",
      problem: { error: "The arguments aren't valid JSON. Nothing was done." },
    });
    expect(prepareCall("get_deal", "[101]")).toMatchObject({ kind: "problem" });
    expect(requests).toEqual([]);
  });

  it("whose arguments don't fit the tool runs nothing and says which", () => {
    expect(prepareCall("get_deal", '{"id": "101"}')).toMatchObject({
      kind: "problem",
      problem: {
        error: "The arguments don't fit the tool. Nothing was done.",
        fields: { id: expect.any(String) },
      },
    });
    expect(prepareCall("list_deals", '{"stage": "closed"}')).toMatchObject({
      problem: { fields: { stage: expect.any(String) } },
    });
    expect(prepareCall("list_deals", '{"close_from": "1 Dec"}')).toMatchObject({
      problem: { fields: { close_from: "Use a date as YYYY-MM-DD" } },
    });
  });

  it("leaves out an argument sent as null", async () => {
    fakeServer();
    const { result } = await run("list_deals", { stage: null, name: null });
    expect(result.matched).toBe(2);
  });
});

describe("money and dates for the model", () => {
  it("writes money as dollars with cents and USD, from integer cents", () => {
    expect(usd(1250000)).toBe("12500.00 USD");
    expect(usd(5)).toBe("0.05 USD");
    expect(usd(125050)).toBe("1250.50 USD");
    expect(usd(-1999)).toBe("-19.99 USD");
    expect(usd(10_000_000_000_001)).toBe("100000000000.01 USD");
  });

  it("gives a deal's value, expected revenue and dates as the API stores them", async () => {
    fakeServer({ "GET /deals": [{ ...DEALS[0], value_cents: 1250000, expected_cents: 125000 }] });
    const { result } = await run("list_deals");
    expect(result.rows).toEqual([
      expect.objectContaining({
        id: 101,
        name: "Alpha order",
        value: "12500.00 USD",
        expected: "1250.00 USD",
        close_date: "2026-12-01",
        stage: "new",
      }),
    ]);
    expect(result.total).toBe("12500.00 USD");
  });
});

const deal = (id: number, more: object) => ({ ...DEALS[0], id, name: `Deal ${id}`, ...more });
const MANY_DEALS = [
  deal(1, { stage: "won", close_date: "2026-11-03", value_cents: 100000 }),
  deal(2, { stage: "won", close_date: "2026-11-30", value_cents: 250050 }),
  deal(3, { stage: "won", close_date: "2026-10-31", value_cents: 999 }),
  deal(4, { stage: "lost", close_date: "2026-11-10" }),
  deal(5, { stage: "proposal", is_late: true, close_date: "2026-11-01", name: "Çelik raf" }),
  deal(6, { stage: "negotiation", organization_id: 2, contact_id: 21 }),
];

describe("list_deals", () => {
  it("filters by stage and close dates, and counts and sums what matched", async () => {
    fakeServer({ "GET /deals": MANY_DEALS });
    const { result, line } = await run("list_deals", {
      stage: "won",
      close_from: "2026-11-01",
      close_to: "2026-11-30",
    });
    expect((result.rows as { id: number }[]).map((r) => r.id)).toEqual([1, 2]);
    expect(result.matched).toBe(2);
    expect(result.total).toBe("3500.50 USD");
    expect(line).toEqual({ text: "Listed deals · Won · 1 Nov 2026 – 30 Nov 2026: 2" });
  });

  it("filters open, closed and late deals", async () => {
    fakeServer({ "GET /deals": MANY_DEALS });
    const ids = async (args: object) =>
      ((await run("list_deals", args)).result.rows as { id: number }[]).map((r) => r.id);
    expect(await ids({ open: true })).toEqual([5, 6]);
    expect(await ids({ open: false })).toEqual([1, 2, 3, 4]);
    expect(await ids({ late: true })).toEqual([5]);
    expect(await ids({ organization_id: 2 })).toEqual([6]);
    expect(await ids({ contact_id: 21 })).toEqual([6]);
    expect(await ids({ close_to: "2026-10-31" })).toEqual([3]);
  });

  it("finds a name by part of it, ignoring capitals and letter marks", async () => {
    fakeServer({ "GET /deals": MANY_DEALS });
    const { result, line } = await run("list_deals", { name: "CELIK" });
    expect((result.rows as { id: number }[]).map((r) => r.id)).toEqual([5]);
    expect(line.text).toBe("Listed deals · “CELIK”: 1");
  });

  it("gives at most 50 rows, with how many matched in all and the sum of them all", async () => {
    const sixty = Array.from({ length: 60 }, (_, i) => deal(i + 1, { value_cents: 100 }));
    fakeServer({ "GET /deals": sixty });
    const { result } = await run("list_deals");
    expect(result.rows).toHaveLength(MAX_ROWS);
    expect(result.matched).toBe(60);
    expect(result.total).toBe("60.00 USD");
    expect(result.note).toBe("Only the first 50 rows are listed.");
  });

  it("names its filters in the line in Ordo's words", async () => {
    fakeServer({ "GET /deals": MANY_DEALS });
    const line = (args: object) => call("list_deals", args).line(WORDS);
    expect(line({ open: true, late: true }).text).toBe("Listed deals · Open · Late");
    expect(line({ open: false, close_from: "2026-12-01" }).text).toBe(
      "Listed deals · Closed · from 1 Dec 2026",
    );
    expect(line({ organization_id: 2, contact_id: 21, close_to: "2026-12-31" }).text).toBe(
      "Listed deals · Organization 2 · Contact 21 · until 31 Dec 2026",
    );
  });
});

describe("the other reading tools", () => {
  it("search sends the words as typed and says what it searched for", async () => {
    const requests = fakeServer({
      "GET /search": {
        organizations: [],
        contacts: [],
        deals: [{ id: 101, name: "Alpha order", hint: null }],
      },
    });
    const { result, line } = await run("search", { q: "alpha & co" });
    expect(requests.at(-1)?.path).toBe("/search?q=alpha%20%26%20co");
    expect(result.deals).toEqual([{ id: 101, name: "Alpha order", hint: null }]);
    expect(line).toEqual({ text: "Searched for “alpha & co”" });
  });

  it("get_deal reads the deal and its timeline, and links to it", async () => {
    const requests = fakeServer({
      "GET /activities": [
        ACTIVITY,
        { ...ACTIVITY, id: 9, kind: "stage_change", from_stage: "new", to_stage: "won" },
      ],
    });
    const ready = call("get_deal", { id: 101 });
    expect(ready.line(WORDS)).toEqual({ text: "Read deal 101", to: "/deals/101" });
    const result = (await ready.run()) as { name: string; timeline: { description: string }[] };
    expect(requests.map((r) => r.path)).toEqual(["/deals/101", "/activities?deal_id=101"]);
    expect(result.name).toBe("Alpha order");
    expect(result.timeline.map((a) => a.description)).toEqual([
      "Called about pricing",
      "Moved from new to won",
    ]);
    expect(ready.line(WORDS, result)).toEqual({ text: "Read deal Alpha order", to: "/deals/101" });
  });

  it("a reading tool the API refuses fails with the API's message", async () => {
    fakeServer({
      "GET /deals/999": status(404, {
        error: {
          code: "not_found",
          message: "This deal doesn't exist. It may have been deleted.",
          fields: {},
        },
      }),
    });
    await expect(call("get_deal", { id: 999 }).run()).rejects.toThrow(
      "This deal doesn't exist. It may have been deleted.",
    );
  });

  it("list_contacts filters by status, organization and name", async () => {
    fakeServer();
    const { result, line } = await run("list_contacts", { organization_id: 1, name: "ann" });
    expect(result.rows).toEqual([
      expect.objectContaining({ id: 11, organization: "Alpha Supply" }),
    ]);
    expect(line.text).toBe("Listed contacts · Organization 1 · “ann”: 1");
    expect((await run("list_contacts", { status: "customer" })).result.matched).toBe(0);
    expect((await run("list_contacts", { status: "lead" })).line.text).toBe(
      "Listed contacts · Lead: 4",
    );
  });

  it("get_contact reads the contact, their deals and their timeline", async () => {
    const requests = fakeServer({
      "GET /contacts/11": {
        ...ACTIVITY,
        id: 11,
        name: "Ann Alpha",
        email: "ann@alpha.test",
        status: "lead",
        organization_name: "Alpha Supply",
        deals: [
          {
            id: 101,
            name: "Alpha order",
            stage: "new",
            value_cents: 100000,
            close_date: "2026-12-01",
          },
        ],
      },
    });
    const { result, line } = await run("get_contact", { id: 11 });
    expect(requests.map((r) => r.path)).toEqual(["/contacts/11", "/activities?contact_id=11"]);
    expect(result.deals).toEqual([
      {
        id: 101,
        name: "Alpha order",
        stage: "new",
        value: "1000.00 USD",
        close_date: "2026-12-01",
      },
    ]);
    expect(line).toEqual({ text: "Read contact Ann Alpha", to: "/contacts/11" });
  });

  it("list_organizations and get_organization", async () => {
    fakeServer();
    const list = await run("list_organizations", { name: "beta" });
    expect(list.result.rows).toEqual([
      expect.objectContaining({ id: 2, name: "Beta Foods", contacts: 1, open_value: "0.00 USD" }),
    ]);
    expect(list.line.text).toBe("Listed organizations · “beta”: 1");
    expect((await run("list_organizations", { industry: "food" })).result.matched).toBe(0);
    const one = await run("get_organization", { id: 1 });
    expect(one.result).toMatchObject({ name: "Alpha Supply", notes: "Pays on time" });
    expect(one.line).toEqual({ text: "Read organization Alpha Supply", to: "/organizations/1" });
  });

  it("list_products shows active products unless asked for others", async () => {
    fakeServer();
    const names = async (args: object) =>
      ((await run("list_products", args)).result.rows as { name: string }[]).map((p) => p.name);
    expect(await names({})).toEqual(["Steel shelving", "Pallet wrap"]);
    expect(await names({ show: "archived" })).toEqual(["Fluorescent tube"]);
    expect(await names({ show: "all", name: "wrap" })).toEqual(["Pallet wrap"]);
    const { result, line } = await run("list_products", { show: "archived" });
    expect(result.rows).toEqual([expect.objectContaining({ unit_price: "4.99 USD" })]);
    expect(line.text).toBe("Listed products · Archived: 1");
  });

  it("list_follow_ups gives the dashboard's follow-ups by state", async () => {
    fakeServer();
    const all = await run("list_follow_ups");
    expect((all.result.rows as { state: string }[]).map((r) => r.state)).toEqual([
      "overdue",
      "today",
      "upcoming",
    ]);
    const overdue = await run("list_follow_ups", { state: "overdue" });
    expect(overdue.result.rows).toEqual([
      expect.objectContaining({ id: 2, follow_up_date: "2026-11-10", deal: "Alpha order" }),
    ]);
    expect(overdue.line.text).toBe("Listed follow-ups · Overdue: 1");
  });

  it("get_dashboard gives the figures in dollars for the period asked", async () => {
    const requests = fakeServer({ "GET /dashboard": { ...DASHBOARD, period: "last_6_months" } });
    const { result, line } = await run("get_dashboard", { period: "last_6_months" });
    expect(requests.at(-1)?.path).toBe("/dashboard?period=last_6_months");
    expect(result).toMatchObject({
      revenue_won: "6600.00 USD",
      deals_won: 11,
      win_rate_percent: 65,
      open_pipeline: { count: 2, value: "2000.00 USD", expected_revenue: "200.00 USD", late: 1 },
    });
    expect(line).toEqual({ text: "Read the dashboard · Last 6 months", to: "/" });
    expect(call("get_dashboard").line(WORDS).text).toBe("Read the dashboard · Last 12 months");
  });

  it("list_invoices' Unpaid holds sent and overdue invoices, with their total", async () => {
    fakeServer(BILLING_REPLIES);
    const { result, line } = await run("list_invoices", { status: "unpaid" });
    expect(
      (result.rows as { number: string; status: string }[]).map((r) => [r.number, r.status]),
    ).toEqual([
      ["INV-0002", "sent"],
      ["INV-0003", "overdue"],
    ]);
    expect(result.total).toBe("756.00 USD");
    expect(line.text).toBe("Listed invoices · Unpaid: 2");
  });

  it("list_quotes filters by status and organization", async () => {
    fakeServer(BILLING_REPLIES);
    const { result, line } = await run("list_quotes", { status: "expired", organization_id: 2 });
    expect(result.rows).toEqual([
      expect.objectContaining({ number: "Q-0003", valid_until: "2026-12-01", total: "378.00 USD" }),
    ]);
    expect(line.text).toBe("Listed quotes · Expired · Organization 2: 1");
  });

  it("list_bills' Unpaid holds overdue bills, and a supplier is found by part of its name", async () => {
    fakeServer(BILLING_REPLIES);
    const unpaid = await run("list_bills", { status: "unpaid" });
    expect((unpaid.result.rows as { number: string }[]).map((r) => r.number)).toEqual([
      "ASM-1",
      "RL-2",
    ]);
    expect(unpaid.result.total).toBe("2501.00 USD");
    const river = await run("list_bills", { supplier: "river" });
    expect(river.result.matched).toBe(1);
    expect(river.line.text).toBe("Listed bills · “river”: 1");
  });

  it("get_quote, get_invoice and get_bill read one each, with their lines, and link to it", async () => {
    fakeServer({
      ...BILLING_REPLIES,
      "GET /quotes/2": quoteWithLines(2, "sent"),
      "GET /invoices/3": { ...invoice(3, "overdue"), lines: [] },
      "GET /bills/1": BILLING_REPLIES["GET /bills"][0],
    });
    const quote = await run("get_quote", { id: 2 });
    expect(quote.result.lines).toEqual([
      {
        description: "Steel shelving",
        quantity: 2,
        unit_price: "189.00 USD",
        amount: "378.00 USD",
      },
    ]);
    expect(quote.line).toEqual({ text: "Read quote Q-0002", to: "/quotes/2" });
    expect((await run("get_invoice", { id: 3 })).line).toEqual({
      text: "Read invoice INV-0003",
      to: "/invoices/3",
    });
    const bill = await run("get_bill", { id: 1 });
    expect(bill.result).toMatchObject({ amount: "1250.50 USD", supplier: "Allied Steel Mills" });
    expect(bill.line).toEqual({ text: "Read bill ASM-1", to: "/bills/1" });
  });
});

describe("in Turkish", () => {
  it("words the lines with the glossary's words", async () => {
    applyLanguage("tr");
    fakeServer({ "GET /deals": MANY_DEALS });
    const turkish: Words = { stage: (key) => (key === "won" ? "Kazanıldı" : key) };
    const ready = call("list_deals", {
      stage: "won",
      close_from: "2026-11-01",
      close_to: "2026-11-30",
    });
    expect(ready.line(turkish, await ready.run()).text).toBe(
      "Fırsatlar listelendi · Kazanıldı · 1 Kas 2026 – 30 Kas 2026: 2",
    );
  });
});
