// One function per tool in shared/copilot-tools.json. Every tool calls Ordo's API with the
// person's session, as any screen does. What a tool returns goes to the model as data; the line
// shown in the panel is worded here, from the tool and its arguments, never by the model.
import { z } from "zod";
import { api, ApiError } from "../api";
import { numberLabel } from "../billing/documents/api";
import {
  activitySchema,
  activityToApi,
  KIND_LABEL,
  KINDS,
  type Activity,
} from "../crm/activities/api";
import {
  contactSchema,
  contactToForm,
  emptyContact,
  STATUSES,
  type Contact,
  type ContactForm,
} from "../crm/contacts/api";
import type { Dashboard } from "../crm/dashboard/api";
import {
  dealSchema,
  dealToApi,
  dealToForm,
  isValidDate,
  moveDeal as moveDealTo,
  type Deal,
  type DealForm,
  type Stage,
} from "../crm/deals/api";
import {
  emptyOrganization,
  organizationSchema,
  organizationToForm,
  type Organization,
  type OrganizationForm,
} from "../crm/organizations/api";
import { productSchema, productToApi, type ProductForm } from "../crm/products/api";
import type { SearchResults } from "../crm/search/api";
import { dateLabel, fold, nowInput, percent, price, toCents } from "../format";
import { t } from "../i18n";
import { STATUS_LABEL as CONTACT_STATUS } from "../ui/badges";
import {
  changedRows,
  moveCard,
  savedRows,
  type Card,
  type CardRow,
  type FieldShown,
} from "./cards";

/** A line in the panel for one tool call, with a link when it names one record. */
export type ToolLine = { text: string; to?: string };

/** Ordo's words that come from loaded data: the stage names. */
export type Words = { stage: (key: string) => string };

/** The most rows a list tool gives the model. */
export const MAX_ROWS = 50;

/** Money as the model gets it: dollars with their cents and the currency, from integer cents. */
export function usd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const whole = Math.floor(Math.abs(cents) / 100);
  return `${sign}${whole}.${String(Math.abs(cents) % 100).padStart(2, "0")} USD`;
}

/** A list cut to MAX_ROWS, with how many matched and, given values, their sum. */
export function listResult<R>(rows: R[], valueCents?: (row: R) => number) {
  return {
    matched: rows.length,
    ...(valueCents ? { total: usd(rows.reduce((sum, r) => sum + valueCents(r), 0)) } : {}),
    rows: rows.slice(0, MAX_ROWS),
    ...(rows.length > MAX_ROWS ? { note: `Only the first ${MAX_ROWS} rows are listed.` } : {}),
  };
}

const has = (text: string | null | undefined, part: string | undefined) =>
  part === undefined || fold(text ?? "").includes(fold(part));

const date = z.string().refine(isValidDate, "Use a date as YYYY-MM-DD");
const id = z.int();

/** The filters a list line names, as " · Won · 1 Dec 2026 – 31 Dec 2026". */
const filters = (parts: (string | false | undefined)[]) =>
  parts
    .filter((p): p is string => !!p)
    .map((p) => ` · ${p}`)
    .join("");
const quoted = (text: string | undefined) => text !== undefined && `“${text}”`;
const counted = (line: string, result?: { matched: number }) =>
  result ? `${line}: ${result.matched}` : line;

function dateRange(from?: string, to?: string) {
  if (from && to) return `${dateLabel(from)} – ${dateLabel(to)}`;
  if (from) return t("from {{date}}", { date: dateLabel(from) });
  if (to) return t("until {{date}}", { date: dateLabel(to) });
  return undefined;
}

const STATUS_LABEL: Record<string, string> = {
  lead: "Lead",
  qualified: "Qualified",
  customer: "Customer",
  draft: "Draft",
  sent: "Sent",
  expired: "Expired",
  accepted: "Accepted",
  declined: "Declined",
  unpaid: "Unpaid",
  paid: "Paid",
  active: "Active",
  archived: "Archived",
  all: "All",
  today: "Due today",
  upcoming: "Upcoming",
};
/** A status or state in Ordo's words. "Overdue" alone is the follow-ups' heading, so it has its own. */
const statusLabel = (key: string | undefined) =>
  key === undefined
    ? undefined
    : key === "overdue"
      ? t("Overdue", { context: "status" })
      : t(STATUS_LABEL[key] ?? key);

// What the model gets for each kind of record: ids, names, and money and dates in plain form.

function dealRow(d: Deal) {
  return {
    id: d.id,
    name: d.name,
    organization: d.organization_name,
    organization_id: d.organization_id,
    contact: d.contact_name,
    contact_id: d.contact_id,
    stage: d.stage,
    value: usd(d.value_cents),
    probability: d.probability,
    expected: usd(d.expected_cents),
    close_date: d.close_date,
    late: d.is_late,
    next_follow_up: d.next_follow_up,
    last_activity_on: d.last_activity_on,
  };
}

function activityRow(a: Activity) {
  return {
    id: a.id,
    kind: a.kind,
    description:
      a.kind === "stage_change" ? `Moved from ${a.from_stage} to ${a.to_stage}` : a.description,
    happened_at: a.happened_at,
    contact: a.contact_name,
    contact_id: a.contact_id,
    deal: a.deal_name,
    deal_id: a.deal_id,
    follow_up_date: a.follow_up_date,
    follow_up_done: a.follow_up_done,
  };
}

const timeline = (activities: Activity[]) => activities.slice(0, MAX_ROWS).map(activityRow);

type ContactRow = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  status: string;
  organization_id: number | null;
  organization_name: string | null;
};
type OrganizationRow = {
  id: number;
  name: string;
  website: string | null;
  industry: string | null;
  contact_count: number;
  open_deal_count: number;
  open_value_cents: number;
};
type ProductRow = {
  id: number;
  name: string;
  description: string | null;
  unit_price_cents: number;
  archived: boolean;
};
type LinkedDeal = {
  id: number;
  name: string;
  stage: string;
  value_cents: number;
  close_date: string;
};
type DocumentRow = {
  id: number;
  number: number;
  organization_id: number | null;
  organization_name: string | null;
  contact_name: string | null;
  issue_date: string;
  expiry_date?: string;
  due_date?: string;
  status: string;
  total_cents: number;
  notes: string | null;
  lines?: {
    description: string;
    quantity: number;
    unit_price_cents: number;
    amount_cents: number;
  }[];
};
type BillRow = {
  id: number;
  number: string;
  supplier: string;
  category: string;
  amount_cents: number;
  bill_date: string;
  due_date: string;
  paid_on: string | null;
  status: string;
  notes: string | null;
};

const linkedDeal = (d: LinkedDeal) => ({
  id: d.id,
  name: d.name,
  stage: d.stage,
  value: usd(d.value_cents),
  close_date: d.close_date,
});

function documentRow(prefix: string, d: DocumentRow) {
  return {
    id: d.id,
    number: numberLabel(prefix, d.number),
    organization: d.organization_name,
    organization_id: d.organization_id,
    contact: d.contact_name,
    issue_date: d.issue_date,
    ...(d.expiry_date !== undefined ? { valid_until: d.expiry_date } : {}),
    ...(d.due_date !== undefined ? { due_date: d.due_date } : {}),
    status: d.status,
    total: usd(d.total_cents),
  };
}

function documentWithLines(prefix: string, d: DocumentRow) {
  return {
    ...documentRow(prefix, d),
    notes: d.notes,
    lines: (d.lines ?? []).map((l) => ({
      description: l.description,
      quantity: l.quantity,
      unit_price: usd(l.unit_price_cents),
      amount: usd(l.amount_cents),
    })),
  };
}

const billRow = (b: BillRow) => ({
  id: b.id,
  number: b.number,
  supplier: b.supplier,
  category: b.category,
  amount: usd(b.amount_cents),
  bill_date: b.bill_date,
  due_date: b.due_date,
  paid_on: b.paid_on,
  status: b.status,
  notes: b.notes,
});

// Each tool, defined with its argument schema so its function is typed by it.

type ReadDefinition<S extends z.ZodType, R> = {
  schema: S;
  run: (args: z.infer<S>) => Promise<R>;
  /** The line while the tool runs (no result yet, or it failed) and once it's done. */
  line: (args: z.infer<S>, words: Words, result?: R) => ToolLine;
};

/** A tool call whose arguments fit, ready to run. */
export type ReadCall = {
  kind: "read";
  run: () => Promise<unknown>;
  line: (words: Words, result?: unknown) => ToolLine;
};

export type ToolEntry = {
  kind: "read" | "change";
  schema: z.ZodType;
  /** Binds arguments that fit the schema to the tool's functions. */
  ready: (args: unknown) => ReadCall | ChangeCall;
};

function readTool<S extends z.ZodType, R>(definition: ReadDefinition<S, R>): ToolEntry {
  return {
    kind: "read",
    schema: definition.schema,
    ready: (raw) => {
      const args = definition.schema.parse(raw);
      return {
        kind: "read",
        run: () => definition.run(args),
        line: (words, result) => definition.line(args, words, result as R | undefined),
      };
    },
  };
}

const getDeal = readTool({
  schema: z.object({ id }),
  run: async ({ id }) => {
    const [deal, activities] = await Promise.all([
      api.get<Deal>(`/deals/${id}`),
      api.get<Activity[]>(`/activities?deal_id=${id}`),
    ]);
    return { ...dealRow(deal), timeline: timeline(activities) };
  },
  line: ({ id }, _, deal) => ({
    text: t("Read deal {{name}}", { name: deal?.name ?? id }),
    to: `/deals/${id}`,
  }),
});

const listDealsArgs = z.object({
  stage: z.enum(["new", "qualified", "proposal", "negotiation", "won", "lost"]).optional(),
  open: z.boolean().optional(),
  late: z.boolean().optional(),
  organization_id: id.optional(),
  contact_id: id.optional(),
  close_from: date.optional(),
  close_to: date.optional(),
  name: z.string().optional(),
});
type ListDealsArgs = z.infer<typeof listDealsArgs>;

const OPEN_STAGES = new Set(["new", "qualified", "proposal", "negotiation"]);

function dealMatches(d: Deal, a: ListDealsArgs): boolean {
  return (
    (a.stage === undefined || d.stage === a.stage) &&
    (a.open === undefined || OPEN_STAGES.has(d.stage) === a.open) &&
    (a.late === undefined || d.is_late === a.late) &&
    (a.organization_id === undefined || d.organization_id === a.organization_id) &&
    (a.contact_id === undefined || d.contact_id === a.contact_id) &&
    (a.close_from === undefined || d.close_date >= a.close_from) &&
    (a.close_to === undefined || d.close_date <= a.close_to) &&
    has(d.name, a.name)
  );
}

const listDeals = readTool({
  schema: listDealsArgs,
  run: async (args) => {
    const deals = (await api.get<Deal[]>("/deals")).filter((d) => dealMatches(d, args));
    const result = listResult(deals, (d) => d.value_cents);
    return { ...result, rows: result.rows.map(dealRow) };
  },
  line: (a, words, result) => ({
    text: counted(
      t("Listed deals{{filters}}", {
        filters: filters([
          a.stage && words.stage(a.stage),
          a.open !== undefined && t(a.open ? "Open" : "Closed"),
          a.late === true && t("Late"),
          a.organization_id !== undefined && t("Organization {{id}}", { id: a.organization_id }),
          a.contact_id !== undefined && t("Contact {{id}}", { id: a.contact_id }),
          dateRange(a.close_from, a.close_to),
          quoted(a.name),
        ]),
      }),
      result,
    ),
  }),
});

const search = readTool({
  schema: z.object({ q: z.string() }),
  run: ({ q }) => api.get<SearchResults>(`/search?q=${encodeURIComponent(q)}`),
  line: ({ q }) => ({ text: t("Searched for “{{q}}”", { q }) }),
});

const listContacts = readTool({
  schema: z.object({
    status: z.enum(["lead", "qualified", "customer"]).optional(),
    organization_id: id.optional(),
    name: z.string().optional(),
  }),
  run: async (a) => {
    const contacts = (await api.get<ContactRow[]>("/contacts")).filter(
      (c) =>
        (a.status === undefined || c.status === a.status) &&
        (a.organization_id === undefined || c.organization_id === a.organization_id) &&
        has(c.name, a.name),
    );
    const result = listResult(contacts);
    return {
      ...result,
      rows: result.rows.map(({ organization_name, ...c }) => ({
        ...c,
        organization: organization_name,
      })),
    };
  },
  line: (a, _, result) => ({
    text: counted(
      t("Listed contacts{{filters}}", {
        filters: filters([
          statusLabel(a.status),
          a.organization_id !== undefined && t("Organization {{id}}", { id: a.organization_id }),
          quoted(a.name),
        ]),
      }),
      result,
    ),
  }),
});

const getContact = readTool({
  schema: z.object({ id }),
  run: async ({ id }) => {
    const [contact, activities] = await Promise.all([
      api.get<ContactRow & { deals: LinkedDeal[] }>(`/contacts/${id}`),
      api.get<Activity[]>(`/activities?contact_id=${id}`),
    ]);
    const { organization_name, deals, ...rest } = contact;
    return {
      ...rest,
      organization: organization_name,
      deals: deals.map(linkedDeal),
      timeline: timeline(activities),
    };
  },
  line: ({ id }, _, contact) => ({
    text: t("Read contact {{name}}", { name: contact?.name ?? id }),
    to: `/contacts/${id}`,
  }),
});

const listOrganizations = readTool({
  schema: z.object({ name: z.string().optional(), industry: z.string().optional() }),
  run: async (a) => {
    const organizations = (await api.get<OrganizationRow[]>("/organizations")).filter(
      (o) => has(o.name, a.name) && (a.industry === undefined || has(o.industry, a.industry)),
    );
    const result = listResult(organizations);
    return {
      ...result,
      rows: result.rows.map(({ open_value_cents, contact_count, open_deal_count, ...o }) => ({
        ...o,
        contacts: contact_count,
        open_deals: open_deal_count,
        open_value: usd(open_value_cents),
      })),
    };
  },
  line: (a, _, result) => ({
    text: counted(
      t("Listed organizations{{filters}}", {
        filters: filters([quoted(a.name), quoted(a.industry)]),
      }),
      result,
    ),
  }),
});

const getOrganization = readTool({
  schema: z.object({ id }),
  run: async ({ id }) => {
    const o = await api.get<{
      id: number;
      name: string;
      website: string | null;
      industry: string | null;
      notes: string | null;
      contacts: { id: number; name: string; job_title: string | null; status: string }[];
      deals: LinkedDeal[];
    }>(`/organizations/${id}`);
    return {
      id: o.id,
      name: o.name,
      website: o.website,
      industry: o.industry,
      notes: o.notes,
      contacts: o.contacts,
      deals: o.deals.map(linkedDeal),
    };
  },
  line: ({ id }, _, organization) => ({
    text: t("Read organization {{name}}", { name: organization?.name ?? id }),
    to: `/organizations/${id}`,
  }),
});

const listProducts = readTool({
  schema: z.object({
    show: z.enum(["active", "archived", "all"]).optional(),
    name: z.string().optional(),
  }),
  run: async ({ show = "active", name }) => {
    const products = (await api.get<ProductRow[]>("/products")).filter(
      (p) => (show === "all" || p.archived === (show === "archived")) && has(p.name, name),
    );
    const result = listResult(products);
    return {
      ...result,
      rows: result.rows.map(({ unit_price_cents, ...p }) => ({
        ...p,
        unit_price: usd(unit_price_cents),
      })),
    };
  },
  line: (a, _, result) => ({
    text: counted(
      t("Listed products{{filters}}", {
        filters: filters([statusLabel(a.show ?? "active"), quoted(a.name)]),
      }),
      result,
    ),
  }),
});

const FOLLOW_UP_STATES = ["overdue", "today", "upcoming"] as const;

const listFollowUps = readTool({
  schema: z.object({ state: z.enum(FOLLOW_UP_STATES).optional() }),
  run: async ({ state }) => {
    const { follow_ups } = await api.get<Dashboard>("/dashboard");
    const rows = FOLLOW_UP_STATES.filter((s) => state === undefined || s === state).flatMap((s) =>
      follow_ups[s].map((a) => ({ state: s, ...activityRow(a) })),
    );
    return listResult(rows);
  },
  line: (a, _, result) => ({
    text: counted(
      t("Listed follow-ups{{filters}}", { filters: filters([statusLabel(a.state)]) }),
      result,
    ),
  }),
});

const PERIOD_LABEL = {
  last_12_months: "Last 12 months",
  last_6_months: "Last 6 months",
  calendar_year: "This year",
} as const;

const getDashboard = readTool({
  schema: z.object({
    period: z.enum(["last_12_months", "last_6_months", "calendar_year"]).optional(),
  }),
  run: async ({ period = "last_12_months" }) => {
    const d = await api.get<Dashboard>(`/dashboard?period=${period}`);
    return {
      period: d.period,
      today: d.today,
      revenue_won: usd(d.revenue_won_cents),
      deals_won: d.deals_won,
      deals_lost: d.deals_lost,
      win_rate_percent: d.win_rate_percent,
      months: d.months.map((m) => ({
        month: m.month,
        revenue_won: usd(m.revenue_cents),
        won: m.won,
        lost: m.lost,
      })),
      open_pipeline: {
        count: d.open.count,
        value: usd(d.open.value_cents),
        expected_revenue: usd(d.open.expected_cents),
        late: d.open.late_count,
        by_stage: d.open.by_stage.map((s) => ({
          stage: s.stage,
          count: s.count,
          value: usd(s.value_cents),
          expected_revenue: usd(s.expected_cents),
        })),
      },
      overdue_follow_ups: d.overdue_count,
    };
  },
  line: ({ period = "last_12_months" }) => ({
    text: t("Read the dashboard{{filters}}", { filters: filters([t(PERIOD_LABEL[period])]) }),
    to: "/",
  }),
});

/** Which shown statuses each choice of a list's filter holds, as the list's own filters do. */
const INVOICE_STATUSES: Record<string, string[]> = {
  draft: ["draft"],
  unpaid: ["sent", "overdue"],
  overdue: ["overdue"],
  paid: ["paid"],
};
const BILL_STATUSES: Record<string, string[]> = {
  unpaid: ["unpaid", "overdue"],
  overdue: ["overdue"],
  paid: ["paid"],
};

function documentList(path: string, prefix: string, statuses: (status: string) => string[]) {
  return async ({ status, organization_id }: { status?: string; organization_id?: number }) => {
    const documents = (await api.get<DocumentRow[]>(path)).filter(
      (d) =>
        (status === undefined || statuses(status).includes(d.status)) &&
        (organization_id === undefined || d.organization_id === organization_id),
    );
    const result = listResult(documents, (d) => d.total_cents);
    return { ...result, rows: result.rows.map((d) => documentRow(prefix, d)) };
  };
}

const documentLine =
  (key: string) =>
  (a: { status?: string; organization_id?: number }, _: Words, result?: { matched: number }) => ({
    text: counted(
      t(key, {
        filters: filters([
          statusLabel(a.status),
          a.organization_id !== undefined && t("Organization {{id}}", { id: a.organization_id }),
        ]),
      }),
      result,
    ),
  });

const listQuotes = readTool({
  schema: z.object({
    status: z.enum(["draft", "sent", "expired", "accepted", "declined"]).optional(),
    organization_id: id.optional(),
  }),
  run: documentList("/quotes", "Q", (s) => [s]),
  line: documentLine("Listed quotes{{filters}}"),
});

const listInvoices = readTool({
  schema: z.object({
    status: z.enum(["draft", "unpaid", "overdue", "paid"]).optional(),
    organization_id: id.optional(),
  }),
  run: documentList("/invoices", "INV", (s) => INVOICE_STATUSES[s]),
  line: documentLine("Listed invoices{{filters}}"),
});

const listBills = readTool({
  schema: z.object({
    status: z.enum(["unpaid", "overdue", "paid"]).optional(),
    supplier: z.string().optional(),
  }),
  run: async ({ status, supplier }) => {
    const bills = (await api.get<BillRow[]>("/bills")).filter(
      (b) =>
        (status === undefined || BILL_STATUSES[status].includes(b.status)) &&
        has(b.supplier, supplier),
    );
    const result = listResult(bills, (b) => b.amount_cents);
    return { ...result, rows: result.rows.map(billRow) };
  },
  line: (a, _, result) => ({
    text: counted(
      t("Listed bills{{filters}}", {
        filters: filters([statusLabel(a.status), quoted(a.supplier)]),
      }),
      result,
    ),
  }),
});

const getQuote = readTool({
  schema: z.object({ id }),
  run: async ({ id }) => documentWithLines("Q", await api.get<DocumentRow>(`/quotes/${id}`)),
  line: ({ id }, _, quote) => ({
    text: t("Read quote {{name}}", { name: quote?.number ?? id }),
    to: `/quotes/${id}`,
  }),
});

const getInvoice = readTool({
  schema: z.object({ id }),
  run: async ({ id }) => documentWithLines("INV", await api.get<DocumentRow>(`/invoices/${id}`)),
  line: ({ id }, _, invoice) => ({
    text: t("Read invoice {{name}}", { name: invoice?.number ?? id }),
    to: `/invoices/${id}`,
  }),
});

const getBill = readTool({
  schema: z.object({ id }),
  run: async ({ id }) => billRow(await api.get<BillRow>(`/bills/${id}`)),
  line: ({ id }, _, bill) => ({
    text: t("Read bill {{name}}", { name: bill?.number ?? id }),
    to: `/bills/${id}`,
  }),
});

// The changing tools. Each one shows a card first and runs only after the person confirms it.

/** A change the record's rules refuse, before any card: the model gets the message and fields. */
export class ToolRefused extends Error {
  readonly fields: Record<string, string>;
  constructor(message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = "ToolRefused";
    this.fields = fields;
  }
}

/** A changing call whose arguments fit, waiting for its card and the person's answer. */
export type ChangeCall = {
  kind: "change";
  /** The card, from the record as it is now. Throws when the change can't be made. */
  prepare: (words: Words) => Promise<Card>;
  /** At Confirm: reads the record again, changes only what was asked, and saves it. */
  apply: (words: Words) => Promise<{ result: unknown; line: ToolLine }>;
};

type ChangeDefinition<S extends z.ZodType> = {
  schema: S;
  prepare: (args: z.infer<S>, words: Words) => Promise<Card>;
  apply: (args: z.infer<S>, words: Words) => Promise<{ result: unknown; line: ToolLine }>;
};

function changeTool<S extends z.ZodType>(definition: ChangeDefinition<S>): ToolEntry {
  return {
    kind: "change",
    schema: definition.schema,
    ready: (raw) => {
      const args = definition.schema.parse(raw);
      return {
        kind: "change",
        prepare: (words) => definition.prepare(args, words),
        apply: (words) => definition.apply(args, words),
      };
    },
  };
}

/** The form after a change: the form now, with each asked field replaced. */
function withChanges<F extends object>(form: F, changes: Partial<F>): F {
  const out = { ...form };
  for (const key of Object.keys(changes) as (keyof F)[]) {
    const value = changes[key];
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** A form checked by its record's own Zod schema, as the form on screen checks it. */
function checked<S extends z.ZodType>(schema: S, form: z.input<S>): z.output<S> {
  const parsed = schema.safeParse(form);
  if (!parsed.success)
    throw new ToolRefused("Check the highlighted fields.", fieldsOf(parsed.error));
  return parsed.data;
}

/** A number the model sent, as the text a person would type in the form, so the form's money and
 *  probability rules (and its rounding) apply to it unchanged. */
const typed = (n: number | undefined) => (n === undefined ? undefined : String(n));

const nameOf = async (path: string) => (await api.get<{ name: string }>(path)).name;

/** The names of the organization and contact a form links to, for its card. */
async function linkNames(form: { organization_id: number | null; contact_id?: number | null }) {
  const [organization, contact] = await Promise.all([
    form.organization_id === null ? "" : nameOf(`/organizations/${form.organization_id}`),
    form.contact_id == null ? "" : nameOf(`/contacts/${form.contact_id}`),
  ]);
  return { organization, contact };
}

type Names = { organization: string; contact: string };

const dealFields = (names: Names, current?: Deal): FieldShown<DealForm>[] => {
  const linked = (id: number | null, now: number | null, nowName: string | null, after: string) =>
    id === null ? "" : id === now ? (nowName ?? "") : after;
  return [
    { key: "name", label: "Name", show: (f) => f.name },
    {
      key: "organization_id",
      label: "Organization",
      show: (f) =>
        linked(
          f.organization_id,
          current?.organization_id ?? null,
          current?.organization_name ?? null,
          names.organization,
        ),
    },
    {
      key: "contact_id",
      label: "Main contact",
      show: (f) =>
        linked(
          f.contact_id,
          current?.contact_id ?? null,
          current?.contact_name ?? null,
          names.contact,
        ),
    },
    { key: "value", label: "Value", show: (f) => price(toCents(f.value)) },
    { key: "probability", label: "Probability", show: (f) => percent(Number(f.probability)) },
    { key: "close_date", label: "Close date", show: (f) => dateLabel(f.close_date) },
  ];
};

const contactFields = (organization: string, current?: Contact): FieldShown<ContactForm>[] => [
  { key: "name", label: "Name", show: (f) => f.name },
  { key: "email", label: "Email", show: (f) => f.email },
  { key: "phone", label: "Phone", show: (f) => f.phone },
  { key: "job_title", label: "Job title", show: (f) => f.job_title },
  {
    key: "organization_id",
    label: "Organization",
    show: (f) =>
      f.organization_id === null
        ? ""
        : f.organization_id === current?.organization_id
          ? (current.organization_name ?? "")
          : organization,
  },
  { key: "status", label: "Status", show: (f) => t(CONTACT_STATUS[f.status]) },
];

const organizationFields: FieldShown<OrganizationForm>[] = [
  { key: "name", label: "Name", show: (f) => f.name },
  { key: "website", label: "Website", show: (f) => f.website },
  { key: "industry", label: "Industry", show: (f) => f.industry },
  { key: "notes", label: "Notes", show: (f) => f.notes },
];

const productFields: FieldShown<ProductForm>[] = [
  { key: "name", label: "Name", show: (f) => f.name },
  { key: "description", label: "Description", show: (f) => f.description },
  { key: "unit_price", label: "Unit price", show: (f) => price(toCents(f.unit_price)) },
];

/** A change card that would change nothing isn't shown: the model is told so instead. */
function changeCard(heading: string, rows: CardRow[]): Card {
  if (!rows.length)
    throw new ToolRefused("Nothing would change: the record already has these values.");
  return { heading, rows };
}

const done = (record: object) => ({ done: true, ...record });

const contactRow = (c: ContactRow) => ({
  id: c.id,
  name: c.name,
  email: c.email,
  phone: c.phone,
  job_title: c.job_title,
  status: c.status,
  organization: c.organization_name,
  organization_id: c.organization_id,
});

const STAGE_KEYS = ["new", "qualified", "proposal", "negotiation", "won", "lost"] as const;

const moveDeal = changeTool({
  schema: z.object({ deal_id: id, stage: z.enum(STAGE_KEYS) }),
  prepare: async ({ deal_id, stage }) => {
    const deal = await api.get<Deal>(`/deals/${deal_id}`);
    return moveCard(deal.name, deal.stage, stage);
  },
  apply: async ({ deal_id, stage }, words) => {
    // The top of the new column, as the stage selector on the deal's page puts it.
    const { deal } = await moveDealTo(deal_id, stage, 0);
    return {
      result: done({ deal: dealRow(deal) }),
      line: {
        text: t("Moved {{deal}} to {{stage}}", { deal: deal.name, stage: words.stage(stage) }),
        to: `/deals/${deal_id}`,
      },
    };
  },
});

const updateDealArgs = z.object({
  id,
  name: z.string().optional(),
  organization_id: id.optional(),
  contact_id: id.optional(),
  value: z.number().optional(),
  probability: z.int().optional(),
  close_date: z.string().optional(),
});

function dealChanges(deal: Deal, a: z.infer<typeof updateDealArgs>): DealForm {
  return withChanges(dealToForm(deal), {
    name: a.name,
    organization_id: a.organization_id,
    contact_id: a.contact_id,
    value: typed(a.value),
    probability: typed(a.probability),
    close_date: a.close_date,
  });
}

const updateDeal = changeTool({
  schema: updateDealArgs,
  prepare: async (a) => {
    const deal = await api.get<Deal>(`/deals/${a.id}`);
    const after = checked(dealSchema, dealChanges(deal, a));
    const names = await linkNames({
      organization_id: a.organization_id ?? null,
      contact_id: a.contact_id ?? null,
    });
    return changeCard(
      t("Change this deal?"),
      changedRows(dealFields(names, deal), dealToForm(deal), after),
    );
  },
  apply: async (a) => {
    // Read again: a teammate may have changed another field since the card was shown.
    const deal = await api.get<Deal>(`/deals/${a.id}`);
    const saved = await api.put<Deal>(
      `/deals/${a.id}`,
      dealToApi(checked(dealSchema, dealChanges(deal, a))),
    );
    return {
      result: done({ deal: dealRow(saved) }),
      line: { text: t("Changed deal {{name}}", { name: saved.name }), to: `/deals/${a.id}` },
    };
  },
});

const contactArgs = {
  name: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  job_title: z.string().optional(),
  organization_id: id.optional(),
  status: z.enum(STATUSES).optional(),
};
const updateContactArgs = z.object({ id, ...contactArgs });

const contactChanges = (contact: Contact, a: z.infer<typeof updateContactArgs>) =>
  withChanges(contactToForm(contact), {
    name: a.name,
    email: a.email,
    phone: a.phone,
    job_title: a.job_title,
    organization_id: a.organization_id,
    status: a.status,
  });

const updateContact = changeTool({
  schema: updateContactArgs,
  prepare: async (a) => {
    const contact = await api.get<Contact>(`/contacts/${a.id}`);
    const after = checked(contactSchema, contactChanges(contact, a));
    const { organization } = await linkNames({ organization_id: a.organization_id ?? null });
    return changeCard(
      t("Change this contact?"),
      changedRows(contactFields(organization, contact), contactToForm(contact), after),
    );
  },
  apply: async (a) => {
    const contact = await api.get<Contact>(`/contacts/${a.id}`);
    const saved = await api.put<Contact>(
      `/contacts/${a.id}`,
      checked(contactSchema, contactChanges(contact, a)),
    );
    return {
      result: done({ contact: contactRow(saved) }),
      line: { text: t("Changed contact {{name}}", { name: saved.name }), to: `/contacts/${a.id}` },
    };
  },
});

const organizationArgs = {
  name: z.string().optional(),
  website: z.string().optional(),
  industry: z.string().optional(),
  notes: z.string().optional(),
};
const updateOrganizationArgs = z.object({ id, ...organizationArgs });

const organizationChanges = (o: Organization, a: z.infer<typeof updateOrganizationArgs>) =>
  withChanges(organizationToForm(o), {
    name: a.name,
    website: a.website,
    industry: a.industry,
    notes: a.notes,
  });

const updateOrganization = changeTool({
  schema: updateOrganizationArgs,
  prepare: async (a) => {
    const organization = await api.get<Organization>(`/organizations/${a.id}`);
    const after = checked(organizationSchema, organizationChanges(organization, a));
    return changeCard(
      t("Change this organization?"),
      changedRows(organizationFields, organizationToForm(organization), after),
    );
  },
  apply: async (a) => {
    const organization = await api.get<Organization>(`/organizations/${a.id}`);
    const saved = await api.put<Organization>(
      `/organizations/${a.id}`,
      checked(organizationSchema, organizationChanges(organization, a)),
    );
    return {
      result: done({ organization: { id: saved.id, name: saved.name } }),
      line: {
        text: t("Changed organization {{name}}", { name: saved.name }),
        to: `/organizations/${a.id}`,
      },
    };
  },
});

const createOrganizationArgs = z.object({ ...organizationArgs, name: z.string() });
const newOrganization = (a: z.infer<typeof createOrganizationArgs>) =>
  checked(organizationSchema, withChanges(emptyOrganization, a));

const createOrganization = changeTool({
  schema: createOrganizationArgs,
  prepare: async (a) => ({
    heading: t("Add this organization?"),
    rows: savedRows(organizationFields, newOrganization(a)),
  }),
  apply: async (a) => {
    const saved = await api.post<Organization>("/organizations", newOrganization(a));
    return {
      result: done({ organization: { id: saved.id, name: saved.name } }),
      line: {
        text: t("Added organization {{name}}", { name: saved.name }),
        to: `/organizations/${saved.id}`,
      },
    };
  },
});

const createContactArgs = z.object({ ...contactArgs, name: z.string() });
const newContact = (a: z.infer<typeof createContactArgs>) =>
  checked(contactSchema, withChanges(emptyContact, a));

const createContact = changeTool({
  schema: createContactArgs,
  prepare: async (a) => {
    const form = newContact(a);
    const { organization } = await linkNames(form);
    return { heading: t("Add this contact?"), rows: savedRows(contactFields(organization), form) };
  },
  apply: async (a) => {
    const saved = await api.post<Contact>("/contacts", newContact(a));
    return {
      result: done({ contact: contactRow(saved) }),
      line: {
        text: t("Added contact {{name}}", { name: saved.name }),
        to: `/contacts/${saved.id}`,
      },
    };
  },
});

const createDealArgs = z.object({
  name: z.string(),
  organization_id: id,
  contact_id: id.optional(),
  stage: z.enum(STAGE_KEYS).optional(),
  value: z.number(),
  probability: z.int().optional(),
  close_date: z.string(),
});

/** A new deal at its stage (New if none), with that stage's probability unless one was asked. */
async function newDeal(a: z.infer<typeof createDealArgs>): Promise<DealForm> {
  const stage = a.stage ?? "new";
  const stages = await api.get<Stage[]>("/stages");
  const probability = a.probability ?? stages.find((s) => s.key === stage)?.probability ?? 0;
  return checked(dealSchema, {
    name: a.name,
    organization_id: a.organization_id,
    contact_id: a.contact_id ?? null,
    stage,
    value: String(a.value),
    probability: String(probability),
    close_date: a.close_date,
  });
}

const createDeal = changeTool({
  schema: createDealArgs,
  prepare: async (a) => {
    const form = await newDeal(a);
    const names = await linkNames(form);
    const rows = savedRows(dealFields(names), form);
    // The stage goes before the value, as in the deal form.
    const value = rows.findIndex((r) => r.label === t("Value"));
    rows.splice(value, 0, { label: t("Stage"), after: form.stage, stage: true });
    return { heading: t("Add this deal?"), rows };
  },
  apply: async (a) => {
    const saved = await api.post<Deal>("/deals", dealToApi(await newDeal(a)));
    return {
      result: done({ deal: dealRow(saved) }),
      line: { text: t("Added deal {{name}}", { name: saved.name }), to: `/deals/${saved.id}` },
    };
  },
});

const createProductArgs = z.object({
  name: z.string(),
  description: z.string().optional(),
  unit_price: z.number(),
});
const newProduct = (a: z.infer<typeof createProductArgs>) =>
  checked(productSchema, {
    name: a.name,
    description: a.description ?? "",
    unit_price: String(a.unit_price),
    archived: false,
  });

const createProduct = changeTool({
  schema: createProductArgs,
  prepare: async (a) => ({
    heading: t("Add this product?"),
    rows: savedRows(productFields, newProduct(a)),
  }),
  apply: async (a) => {
    const saved = await api.post<ProductRow>("/products", productToApi(newProduct(a)));
    return {
      result: done({
        product: { id: saved.id, name: saved.name, unit_price: usd(saved.unit_price_cents) },
      }),
      line: {
        text: t("Added product {{name}}", { name: saved.name }),
        to: `/products/${saved.id}`,
      },
    };
  },
});

const logActivityArgs = z.object({
  kind: z.enum(KINDS),
  description: z.string(),
  contact_id: id.optional(),
  deal_id: id.optional(),
  happened_at: z.string().optional(),
  follow_up_date: z.string().optional(),
});

/** The activity to save, now if no time was given, checked by the activity form's rules. */
const newActivity = (a: z.infer<typeof logActivityArgs>, now: string) =>
  checked(activitySchema, {
    kind: a.kind,
    description: a.description,
    happened_at: (a.happened_at ?? now).slice(0, 16),
    contact_id: a.contact_id ?? null,
    deal_id: a.deal_id ?? null,
    follow_up_date: a.follow_up_date ?? "",
    follow_up_done: false,
  });

const activityLink = (a: { deal_id: number | null; contact_id: number | null }) =>
  a.deal_id !== null ? `/deals/${a.deal_id}` : `/contacts/${a.contact_id}`;

function logActivityTool() {
  // "Now" is when the model asked, so the card and the saved activity say the same time.
  const asked = new WeakMap<object, string>();
  const at = (a: object) => {
    if (!asked.has(a)) asked.set(a, nowInput());
    return asked.get(a) ?? nowInput();
  };
  return changeTool({
    schema: logActivityArgs,
    prepare: async (a) => {
      const form = newActivity(a, at(a));
      const [contact, deal] = await Promise.all([
        form.contact_id === null ? "" : nameOf(`/contacts/${form.contact_id}`),
        form.deal_id === null ? "" : nameOf(`/deals/${form.deal_id}`),
      ]);
      const rows: CardRow[] = [
        { label: t("Type"), after: t(KIND_LABEL[form.kind]) },
        { label: t("Description"), after: form.description },
        {
          label: t("When it happened"),
          after: `${dateLabel(form.happened_at)} ${form.happened_at.slice(11, 16)}`,
        },
        { label: t("Contact"), after: contact },
        { label: t("Deal"), after: deal },
        {
          label: t("Follow-up date"),
          after: form.follow_up_date && dateLabel(form.follow_up_date),
        },
      ];
      return { heading: t("Log this activity?"), rows: rows.filter((r) => r.after !== "") };
    },
    apply: async (a) => {
      const saved = await api.post<Activity>("/activities", activityToApi(newActivity(a, at(a))));
      return {
        result: done({ activity: activityRow(saved) }),
        line: {
          text: t("Logged an activity: {{description}}", { description: saved.description }),
          to: activityLink(saved),
        },
      };
    },
  });
}

async function followUp(activityId: number): Promise<Activity> {
  const activity = (await api.get<Activity[]>("/activities")).find((a) => a.id === activityId);
  if (!activity) throw new ToolRefused("This activity doesn't exist. It may have been deleted.");
  if (!activity.follow_up_date) throw new ToolRefused("Add a follow-up date first");
  return activity;
}

const markFollowUpDone = changeTool({
  schema: z.object({ activity_id: id }),
  prepare: async ({ activity_id }) => {
    const activity = await followUp(activity_id);
    const linked = [activity.contact_name, activity.deal_name].filter(Boolean).join(" · ");
    return {
      heading: t("Mark this follow-up done?"),
      rows: [
        { label: t("Description"), after: activity.description },
        { label: t("Follow-up date"), after: dateLabel(activity.follow_up_date ?? "") },
        ...(linked ? [{ label: t("Linked to"), after: linked }] : []),
      ],
    };
  },
  apply: async ({ activity_id }) => {
    const saved = await api.patch<Activity>(`/activities/${activity_id}/follow-up`, {
      done: true,
    });
    return {
      result: done({ activity: activityRow(saved) }),
      line: {
        text: t("Marked follow-up done: {{description}}", { description: saved.description }),
        to: activityLink(saved),
      },
    };
  },
});

export const TOOLS: Record<string, ToolEntry> = {
  search,
  list_deals: listDeals,
  get_deal: getDeal,
  list_contacts: listContacts,
  get_contact: getContact,
  list_organizations: listOrganizations,
  get_organization: getOrganization,
  list_products: listProducts,
  list_follow_ups: listFollowUps,
  get_dashboard: getDashboard,
  list_quotes: listQuotes,
  list_invoices: listInvoices,
  list_bills: listBills,
  get_quote: getQuote,
  get_invoice: getInvoice,
  get_bill: getBill,
  move_deal: moveDeal,
  log_activity: logActivityTool(),
  mark_follow_up_done: markFollowUpDone,
  update_deal: updateDeal,
  update_contact: updateContact,
  update_organization: updateOrganization,
  create_organization: createOrganization,
  create_contact: createContact,
  create_deal: createDeal,
  create_product: createProduct,
};

/** What was wrong with a call, for the model: nothing ran. */
export type CallProblem = {
  kind: "problem";
  problem: { error: string; fields?: Record<string, string> };
};

/** A call from the model, checked: its tool must exist and its arguments must fit. */
export function prepareCall(
  name: string,
  argumentsText: string,
): ReadCall | ChangeCall | CallProblem {
  // Own keys only: "constructor" or "toString" is a name the model can send, not a tool.
  const tool = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined;
  if (!tool) return problem(`There is no tool named ${name}. Use only the tools listed.`);
  let raw: unknown;
  try {
    raw = argumentsText.trim() ? JSON.parse(argumentsText) : {};
  } catch {
    return problem("The arguments aren't valid JSON. Nothing was done.");
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return problem("The arguments must be a JSON object. Nothing was done.");
  // Models often send null for an argument they leave out.
  const args = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null));
  const parsed = tool.schema.safeParse(args);
  if (!parsed.success)
    return problem("The arguments don't fit the tool. Nothing was done.", fieldsOf(parsed.error));
  return tool.ready(parsed.data);
}

function problem(error: string, fields?: Record<string, string>): CallProblem {
  return { kind: "problem", problem: fields ? { error, fields } : { error } };
}

/** A Zod error's messages by field, the first one for each. */
export function fieldsOf(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[issue.path.join(".") || "arguments"] ??= issue.message;
  return fields;
}

/** A failed call's result for the model: the API's message and fields, or a plain one. */
export function failure(err: unknown) {
  if (err instanceof ApiError || err instanceof ToolRefused)
    return {
      error: err.message,
      ...(Object.keys(err.fields).length ? { fields: err.fields } : {}),
    };
  return { error: "The tool failed. Nothing was done." };
}
