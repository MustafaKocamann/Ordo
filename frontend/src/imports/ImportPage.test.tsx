// Import records, against the fake backend: bringing the data in, the model's offer, mapping by
// hand, the preview and accepting it.
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent, { PointerEventsCheckLevel } from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import { fakeServer, renderApp, status, type FakeRequest, WARM_UP } from "../crm/testing";
import { applyLanguage } from "../i18n";
import type { Mapping, Preview, PreviewRow } from "./api";
import { PRIVACY } from "./ImportParts";

beforeAll(async () => {
  fakeServer();
  renderApp("/nowhere");
  await screen.findByRole("heading", { level: 1 }, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

afterEach(() => {
  applyLanguage("en");
  vi.unstubAllGlobals();
});

const user = userEvent.setup({ delay: null, pointerEventsCheck: PointerEventsCheckLevel.Never });

const ACCOUNTS = '"ID","NAME","WEBSITE"\r\n"1","Kestrel Logistics","kestrel.example"\r\n';
const ORGS: Mapping = {
  kind: "organizations",
  columns: [null, "name", "website"],
  amounts: "dot",
  dates: "iso",
  values: {},
};

const row = (
  line: number,
  outcome: PreviewRow["outcome"],
  name: string,
  more = {},
): PreviewRow => ({
  line,
  outcome,
  values: { name, website: null, industry: null },
  problem: null,
  same_as: null,
  note: null,
  ...more,
});

function preview(more: Partial<Preview> = {}): Preview {
  const rows = more.rows ?? [
    row(2, "added", "Kestrel Logistics"),
    row(3, "added", "Harbor & Pine"),
  ];
  return {
    columns: ["ID", "NAME", "WEBSITE"],
    examples: [["1"], ["Kestrel Logistics"], ["kestrel.example"]],
    mapping: ORGS,
    settled: true,
    known: true,
    model: true,
    hints: [],
    open: {},
    counts: {
      added: rows.filter((r) => r.outcome === "added").length,
      skipped: rows.filter((r) => r.outcome === "skipped").length,
      invalid: rows.filter((r) => r.outcome === "invalid").length,
    },
    rows,
    ...more,
  };
}

const PASTED = "Firma\tYetkili\nKestrel\tMira\n";
const UNKNOWN = preview({
  columns: ["Firma", "Yetkili"],
  mapping: null,
  settled: false,
  known: false,
  rows: [],
});
const CONTACTS: Mapping = {
  kind: "contacts",
  columns: ["organization", "name"],
  amounts: "dot",
  dates: "iso",
  values: {},
};
const MAPPED = preview({
  columns: ["Firma", "Yetkili"],
  examples: [["Kestrel"], ["Mira"]],
  mapping: CONTACTS,
  settled: false,
  known: false,
  rows: [
    {
      ...row(2, "added", "Mira"),
      values: { name: "Mira", email: null, organization: null },
      note: "Organization not found, added without one",
    },
  ],
});

const calls = (requests: FakeRequest[], path: string) =>
  requests.filter((r) => r.method === "POST" && r.path === path);

/** An answer held back until the test lets it go, for what happens while a request is out. */
function held<T>(answer: T) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => (release = r));
  return { reply: async () => (await gate, answer), release };
}

/** A line of text whose numbers are in spans of their own (WithNumbers). */
const sentence = (text: string) =>
  screen.getByText((_, el) => el?.tagName === "P" && el.textContent === text);

/** Lets every answer already let go be drawn. */
const settle = () => new Promise((r) => setTimeout(r, 30));

async function chooseFile(text = ACCOUNTS, name = "accounts.csv") {
  await user.upload(
    screen.getByLabelText("CSV file"),
    new File([text], name, { type: "text/csv" }),
  );
}

async function pasteRows(text = PASTED) {
  await user.click(screen.getByRole("radio", { name: "Paste the rows" }));
  await user.click(screen.getByLabelText("Rows to import"));
  await user.paste(text);
}

async function open() {
  renderApp("/import");
  return screen.findByRole("heading", { level: 1, name: "Import records" });
}

describe("reaching it", () => {
  it("opens from the user menu, under Company settings", async () => {
    fakeServer();
    renderApp("/");
    await user.click(await screen.findByRole("button", { name: "Account menu" }));
    const items = (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
    expect(
      items.slice(items.indexOf("Company settings"), items.indexOf("Company settings") + 2),
    ).toEqual(["Company settings", "Import records"]);
    await user.click(screen.getByRole("menuitem", { name: "Import records" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Import records" }),
    ).toBeInTheDocument();
  });
});

describe("bringing the data in", () => {
  it("reads a chosen file, previews it and focuses the columns", async () => {
    const requests = fakeServer({ "POST /import/preview": preview() });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    const heading = await screen.findByRole("heading", { name: "Columns" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(calls(requests, "/import/preview")[0].body).toEqual({ text: ACCOUNTS });
    expect(screen.getByLabelText("Kind of record")).toHaveDisplayValue("Organizations");
    expect(screen.getByLabelText("NAME")).toHaveDisplayValue("Name");
    expect(screen.getByLabelText("ID")).toHaveDisplayValue("Don't import");
    expect(screen.getByText("kestrel.example")).toBeInTheDocument();
    expect(sentence("2 to add · 0 skipped · 0 not imported")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import 2 records" })).toBeEnabled();
    expect(calls(requests, "/import/plan")).toEqual([]);
  });

  it("sends the chosen kind", async () => {
    const requests = fakeServer({ "POST /import/preview": preview() });
    await open();
    await chooseFile();
    await user.selectOptions(screen.getByLabelText("What's in it"), "Organizations");
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await screen.findByRole("heading", { name: "Columns" });
    expect(calls(requests, "/import/preview")[0].body).toEqual({
      text: ACCOUNTS,
      kind: "organizations",
    });
  });

  it("says what's missing, or too large, before sending anything", async () => {
    const requests = fakeServer();
    await open();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a file to import");
    await chooseFile("x".repeat(1024 * 1024 + 1));
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This is over 1 MB. Split it into smaller files.",
    );
    await user.click(screen.getByRole("radio", { name: "Paste the rows" }));
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Paste the rows to import");
    expect(calls(requests, "/import/preview")).toEqual([]);
  });

  it("shows the server's message when the data can't be read", async () => {
    fakeServer({
      "POST /import/preview": status(422, {
        error: {
          code: "import_too_many_rows",
          message: "This has more than 1,000 rows. Split it into smaller files.",
          fields: {},
        },
      }),
    });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("more than 1,000 rows");
  });

  it("forgets the preview once the data changes, or can't be read", async () => {
    let reads = 0;
    fakeServer({
      "POST /import/preview": () =>
        ++reads === 1
          ? preview()
          : status(422, {
              error: {
                code: "import_no_rows",
                message: "There are no rows under the column names.",
                fields: {},
              },
            }),
    });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(await screen.findByRole("button", { name: "Import 2 records" })).toBeEnabled();
    // Typing in the box: the preview was of the text before, so it goes, with its button.
    await user.type(screen.getByLabelText("Rows to import"), "x");
    expect(screen.queryByRole("heading", { name: "Preview" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Import \d/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("There are no rows");
    expect(screen.queryByRole("heading", { name: "Columns" })).not.toBeInTheDocument();

    // Another source drops the message of the one before.
    await user.click(screen.getByRole("radio", { name: "Choose a file" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the button, and its focus, while reading and after a refusal", async () => {
    const refusal = held(
      status(422, {
        error: {
          code: "import_no_rows",
          message: "There are no rows under the column names.",
          fields: {},
        },
      }),
    );
    const requests = fakeServer({ "POST /import/preview": refusal.reply });
    await open();
    await pasteRows("Name,Website\n");
    screen.getByRole("button", { name: "Read the data" }).focus();
    await user.keyboard("{Enter}");
    const reading = await screen.findByRole("button", { name: "Reading…" });
    expect(reading).toBeEnabled();
    expect(reading).toHaveFocus();
    await user.keyboard("{Enter}");
    refusal.release();
    expect(await screen.findByRole("alert")).toHaveTextContent("There are no rows");
    expect(screen.getByRole("button", { name: "Read the data" })).toHaveFocus();
    expect(calls(requests, "/import/preview")).toHaveLength(1);
  });

  it("drops a read that answers after the data changed", async () => {
    const late = held(preview());
    fakeServer({ "POST /import/preview": late.reply });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await screen.findByRole("button", { name: "Reading…" });
    await user.type(screen.getByLabelText("Rows to import"), "x");
    late.release();
    await settle();
    expect(screen.queryByRole("heading", { name: "Columns" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Import \d/ })).not.toBeInTheDocument();
  });

  it("forgets the preview when the read fails after one worked", async () => {
    let reads = 0;
    fakeServer({
      "POST /import/preview": () =>
        ++reads === 1
          ? preview()
          : status(422, {
              error: {
                code: "import_no_rows",
                message: "There are no rows under the column names.",
                fields: {},
              },
            }),
    });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await screen.findByRole("button", { name: "Import 2 records" });
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("There are no rows");
    expect(screen.queryByRole("button", { name: /^Import \d/ })).not.toBeInTheDocument();
  });
});

describe("columns Ordo doesn't know", () => {
  it("says what goes to the model before asking, and sends nothing on mapping by hand", async () => {
    const requests = fakeServer({
      "POST /import/preview": ({ body }: FakeRequest) =>
        (body as { mapping?: Mapping }).mapping ? MAPPED : UNKNOWN,
    });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    const offer = await screen.findByRole("heading", { name: "Ordo doesn't know these columns" });
    await waitFor(() => expect(offer).toHaveFocus());
    expect(screen.getByText(PRIVACY)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Columns" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Map the columns myself" }));
    expect(
      await screen.findByText("Choose the kind of record to map the columns."),
    ).toBeInTheDocument();
    // The button has gone with the offer, so focus goes to the columns.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Columns" })).toHaveFocus());
    await user.selectOptions(screen.getByLabelText("Kind of record"), "Contacts");
    await waitFor(() => expect(calls(requests, "/import/preview")).toHaveLength(2));
    expect(calls(requests, "/import/preview")[1].body).toEqual({ text: PASTED, kind: "contacts" });
    expect(calls(requests, "/import/plan")).toEqual([]);
  });

  it("asks the model only when the person presses Work out the columns", async () => {
    const requests = fakeServer({
      "POST /import/preview": ({ body }: FakeRequest) =>
        (body as { mapping?: Mapping }).mapping ? MAPPED : UNKNOWN,
      "POST /import/plan": { mapping: CONTACTS },
    });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await user.click(await screen.findByRole("button", { name: "Work out the columns" }));
    const heading = await screen.findByRole("heading", { name: "Columns" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(calls(requests, "/import/plan")).toHaveLength(1);
    expect(calls(requests, "/import/plan")[0].body).toEqual({ text: PASTED });
    expect(calls(requests, "/import/preview")[1].body).toEqual({ text: PASTED, mapping: CONTACTS });
    expect(screen.getByLabelText("Firma")).toHaveDisplayValue("Organization");
    expect(screen.getByText("Organization not found, added without one")).toBeInTheDocument();
  });

  it("drops the model's plan if the data changed while it worked", async () => {
    const late = held({ mapping: CONTACTS });
    const requests = fakeServer({
      "POST /import/preview": ({ body }: FakeRequest) =>
        (body as { mapping?: Mapping }).mapping ? MAPPED : UNKNOWN,
      "POST /import/plan": late.reply,
    });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await user.click(await screen.findByRole("button", { name: "Work out the columns" }));
    const working = await screen.findByRole("button", { name: "Working out the columns…" });
    expect(working).toHaveFocus();
    await user.type(screen.getByLabelText("Rows to import"), "x");
    late.release();
    await settle();
    expect(calls(requests, "/import/preview")).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Columns" })).not.toBeInTheDocument();
  });

  it("never offers the model for an export Ordo knows, settled or not", async () => {
    fakeServer({ "POST /import/preview": { ...UNKNOWN, known: true } });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    const columns = await screen.findByRole("heading", { name: "Columns" });
    await waitFor(() => expect(columns).toHaveFocus());
    expect(screen.queryByText(PRIVACY)).not.toBeInTheDocument();
    expect(screen.queryByText(/model isn't set up/)).not.toBeInTheDocument();
  });

  it("leaves the boxes to fill in when the model fails", async () => {
    fakeServer({
      "POST /import/preview": UNKNOWN,
      "POST /import/plan": status(502, {
        error: {
          code: "import_model_failed",
          message: "Ordo's model couldn't work out the columns. Map them yourself below.",
          fields: {},
        },
      }),
    });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await user.click(await screen.findByRole("button", { name: "Work out the columns" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't work out the columns");
    expect(screen.getByRole("heading", { name: "Columns" })).toBeInTheDocument();
  });

  it("goes straight to the boxes when the model isn't set up", async () => {
    const requests = fakeServer({ "POST /import/preview": { ...UNKNOWN, model: false } });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(
      await screen.findByText("Ordo's model isn't set up, so map the columns yourself below."),
    ).toBeInTheDocument();
    expect(screen.queryByText(PRIVACY)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Columns" })).toBeInTheDocument();
    expect(calls(requests, "/import/plan")).toEqual([]);
  });
});

describe("the columns", () => {
  it("asks for a new preview, never a new plan, when a box changes", async () => {
    const requests = fakeServer({ "POST /import/preview": preview() });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await user.selectOptions(await screen.findByLabelText("ID"), "Website");
    await waitFor(() => expect(calls(requests, "/import/preview")).toHaveLength(2));
    // Website goes to one column only, so the column that had it is left out.
    expect(
      (calls(requests, "/import/preview")[1].body as { mapping: Mapping }).mapping.columns,
    ).toEqual(["website", "name", null]);
    expect(calls(requests, "/import/plan")).toEqual([]);
  });

  it("keeps the columns, and the focus, when the kind changes to one they don't settle", async () => {
    const deals = { ...ORGS, kind: "deals" as const, columns: [null, "name", null] };
    fakeServer({
      "POST /import/preview": ({ body }: FakeRequest) =>
        (body as { kind?: string }).kind ? preview({ mapping: deals, settled: false }) : preview(),
    });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await user.selectOptions(await screen.findByLabelText("Kind of record"), "Deals");
    await waitFor(() =>
      expect(screen.getByLabelText("Kind of record")).toHaveDisplayValue("Deals"),
    );
    expect(screen.queryByText(PRIVACY)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Kind of record")).toHaveFocus();
  });

  it("holds Import while a new preview is on its way, and puts a failed change back", async () => {
    let reads = 0;
    const late = held(
      status(500, {
        error: { code: "server_error", message: "Something went wrong on the server.", fields: {} },
      }),
    );
    const requests = fakeServer({
      "POST /import/preview": () => (++reads === 1 ? preview() : late.reply()),
    });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await user.selectOptions(await screen.findByLabelText("ID"), "Website");
    await user.click(screen.getByRole("button", { name: "Import 2 records" }));
    expect(calls(requests, "/import/commit")).toEqual([]);
    late.release();
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    // The preview below is of the mapping before, so the boxes show that one again.
    expect(screen.getByLabelText("ID")).toHaveDisplayValue("Don't import");
  });

  it("shows the hints and a box for each stage Ordo doesn't know", async () => {
    const deals: Mapping = { ...ORGS, kind: "deals", columns: [null, "name", "stage"] };
    const requests = fakeServer({
      "POST /import/preview": preview({
        mapping: deals,
        hints: [
          "This export has AccountId but not Account.Name. Add Account.Name to the export's query, so Ordo can find each organization by its name.",
        ],
        open: { stage: ["Discovery"] },
        rows: [],
      }),
    });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(await screen.findByText(/Add Account.Name to the export's query/)).toBeInTheDocument();
    expect(screen.getByLabelText("Amounts are written like")).toHaveDisplayValue("1,234.56");
    await user.selectOptions(screen.getByLabelText("Dates are written like"), "27.12.2026");
    await waitFor(() => expect(calls(requests, "/import/preview")).toHaveLength(2));
    expect((calls(requests, "/import/preview")[1].body as { mapping: Mapping }).mapping.dates).toBe(
      "dmy",
    );
    await user.selectOptions(screen.getByLabelText("Discovery"), "Qualified");
    await waitFor(() => expect(calls(requests, "/import/preview")).toHaveLength(3));
    expect(
      (calls(requests, "/import/preview")[2].body as { mapping: Mapping }).mapping.values,
    ).toEqual({
      stage: { Discovery: "qualified" },
    });
  });
});

describe("the preview", () => {
  const ROWS = [
    row(2, "added", "Kestrel Logistics", {
      values: { name: "Kestrel Logistics", website: "https://kestrel.example" },
    }),
    row(3, "skipped", "Harbor & Pine"),
    row(4, "skipped", "Harbor & Pine", { same_as: 3 }),
    row(5, "invalid", "Mills", {
      problem: { field: "website", message: "Enter a valid web address, like example.com" },
    }),
  ];

  it("shows what happens to each row, and why", async () => {
    fakeServer({ "POST /import/preview": preview({ rows: ROWS }) });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    const table = await screen.findByRole("table", { name: "Preview" });
    const lines = within(table).getAllByRole("row").slice(1);
    expect(lines.map((r) => r.textContent)).toEqual([
      "2To addKestrel Logisticshttps://kestrel.example—",
      "3SkippedHarbor & Pine——Already in Ordo",
      "4SkippedHarbor & Pine——Same as line 3",
      "5Not importedMills——Website: Enter a valid web address, like example.com",
    ]);
    expect(sentence("1 to add · 2 skipped · 1 not imported")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Not imported" }));
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    // Numbers in the mono face: the line, and each count.
    expect(within(within(table).getAllByRole("row")[1]).getAllByRole("cell")[0]).toHaveClass(
      "num",
      "text-right",
    );
    const counts = sentence("1 to add · 2 skipped · 1 not imported");
    expect([...counts.querySelectorAll(".num")].map((n) => n.textContent)).toEqual(["1", "2", "1"]);
  });

  it("says so when no row is of the kind shown", async () => {
    fakeServer({ "POST /import/preview": preview() });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await user.click(await screen.findByRole("radio", { name: "Skipped" }));
    const table = screen.getByRole("table", { name: "Preview" });
    expect(within(table).getByText("No rows like this.")).toBeInTheDocument();
  });

  it("shows every field that's mapped, with numbers and dates in the mono face", async () => {
    const deals: Mapping = {
      kind: "deals",
      columns: ["name", "organization", "stage", "value", "probability", "close_date"],
      amounts: "dot",
      dates: "iso",
      values: {},
    };
    const values = {
      name: "Kestrel fleet",
      organization: "Kestrel",
      organization_id: 1,
      stage: "proposal",
      value: 2_400_000,
      probability: 75,
      close_date: "2027-02-15",
    };
    fakeServer({
      "POST /import/preview": preview({
        mapping: deals,
        columns: ["Name", "Org", "Stage", "Amount", "Probability", "Close"],
        examples: [[], [], [], [], [], []],
        rows: [row(2, "added", "Kestrel fleet", { values })],
      }),
    });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    const table = await screen.findByRole("table", { name: "Preview" });
    const heads = within(table)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(heads).toEqual([
      "Line",
      "What happens",
      "Name",
      "Organization",
      "Stage",
      "Value",
      "Probability",
      "Close date",
      "Reason",
    ]);
    const cells = within(within(table).getAllByRole("row")[1]).getAllByRole("cell");
    expect(cells.map((c) => c.textContent)).toEqual([
      "2",
      "To add",
      "Kestrel fleet",
      "Kestrel",
      "Proposal",
      "$24,000",
      "75%",
      "15 Feb 2027",
      "",
    ]);
    for (const cell of cells.slice(5, 8)) expect(cell).toHaveClass("num");
    expect(cells[7]).toHaveClass("whitespace-nowrap");
  });

  it("shows a contact's phone and status when they're mapped", async () => {
    const contacts: Mapping = { ...CONTACTS, columns: ["name", "mobile_phone", "status"] };
    fakeServer({
      "POST /import/preview": preview({
        mapping: contacts,
        columns: ["Name", "Mobile", "Status"],
        examples: [[], [], []],
        rows: [
          row(2, "added", "Mira", {
            values: { name: "Mira", phone: "555 0101", status: "customer", organization: null },
          }),
        ],
      }),
    });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    const table = await screen.findByRole("table", { name: "Preview" });
    const cells = within(within(table).getAllByRole("row")[1]).getAllByRole("cell");
    expect(cells.map((c) => c.textContent)).toEqual([
      "2",
      "To add",
      "Mira",
      "—",
      "555 0101",
      "—",
      "Customer",
      "",
    ]);
  });

  it("can't import when there's nothing to add", async () => {
    fakeServer({ "POST /import/preview": preview({ rows: [row(2, "skipped", "Kestrel")] }) });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    expect(await screen.findByRole("button", { name: "Import 0 records" })).toBeDisabled();
  });
});

describe("accepting", () => {
  it("imports what the preview showed, then links to the records", async () => {
    const requests = fakeServer({
      "POST /import/preview": preview(),
      "POST /import/commit": {
        counts: { added: 2, skipped: 1, invalid: 0 },
        added: [
          { line: 2, id: 41, name: "Kestrel Logistics" },
          { line: 3, id: 42, name: "Harbor & Pine" },
        ],
      },
    });
    await open();
    await chooseFile();
    await user.selectOptions(screen.getByLabelText("What's in it"), "Organizations");
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    await user.click(await screen.findByRole("button", { name: "Import 2 records" }));
    const heading = await screen.findByRole("heading", { name: "Import finished" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(calls(requests, "/import/commit")[0].body).toEqual({
      text: ACCOUNTS,
      mapping: ORGS,
      expected: 2,
    });
    expect(sentence("2 records added")).toBeInTheDocument();
    expect(sentence("1 skipped as a duplicate")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Harbor & Pine" })).toHaveAttribute(
      "href",
      "/organizations/42",
    );
    expect(screen.getByRole("link", { name: "Open the organizations" })).toHaveAttribute(
      "href",
      "/organizations",
    );
    await user.click(screen.getByRole("button", { name: "Import more" }));
    const data = await screen.findByRole("heading", { name: "The data" });
    await waitFor(() => expect(data).toHaveFocus());
    // An empty form: the next file's kind is worked out again.
    expect(screen.getByLabelText("What's in it")).toHaveDisplayValue(
      "Work it out from the columns",
    );
  });

  it("keeps the button, and its focus, while importing, and shows what was saved", async () => {
    const saved = held({
      counts: { added: 2, skipped: 0, invalid: 0 },
      added: [
        { line: 2, id: 41, name: "Kestrel Logistics" },
        { line: 3, id: 42, name: "Harbor & Pine" },
      ],
    });
    const requests = fakeServer({
      "POST /import/preview": preview(),
      "POST /import/commit": saved.reply,
    });
    await open();
    await pasteRows();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    (await screen.findByRole("button", { name: "Import 2 records" })).focus();
    await user.keyboard("{Enter}");
    const importing = await screen.findByRole("button", { name: "Importing…" });
    expect(importing).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(calls(requests, "/import/commit")).toHaveLength(1);
    // The data changing now doesn't hide that the records were saved.
    await user.type(screen.getByLabelText("Rows to import"), "x");
    saved.release();
    expect(await screen.findByRole("heading", { name: "Import finished" })).toBeInTheDocument();
    expect(sentence("2 records added")).toBeInTheDocument();
  });

  it("reads the preview again when Ordo's records changed since", async () => {
    const requests = fakeServer({
      "POST /import/preview": preview(),
      "POST /import/commit": status(409, {
        error: {
          code: "import_changed",
          message: "Ordo's records changed since the preview. Check the preview again.",
          fields: {},
        },
      }),
    });
    await open();
    await chooseFile();
    await user.click(screen.getByRole("button", { name: "Read the data" }));
    (await screen.findByRole("button", { name: "Import 2 records" })).focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("changed since the preview");
    // The preview was read again, so focus goes to its heading, and from there to the new count.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Preview" })).toHaveFocus());
    await waitFor(() => expect(calls(requests, "/import/preview")).toHaveLength(2));
    expect(calls(requests, "/import/preview")[1].body).toEqual({ text: ACCOUNTS, mapping: ORGS });
  });
});

describe("in Turkish", () => {
  it("has no English left", async () => {
    applyLanguage("tr");
    fakeServer({ "POST /import/preview": UNKNOWN });
    renderApp("/import");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Kayıtları içe aktar" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Satırları yapıştırın" }));
    await user.click(screen.getByLabelText("İçe aktarılacak satırlar"));
    await user.paste(PASTED);
    await user.click(screen.getByRole("button", { name: "Verileri oku" }));
    expect(
      await screen.findByRole("heading", { name: "Ordo bu sütunları tanımıyor" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ordo, sütunları çıkarmak için sütun adlarını ve ilk 20 satırı modeline (OpenRouter) gönderecek.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sütunları kendim eşleyeceğim" }),
    ).toBeInTheDocument();
  });
});
