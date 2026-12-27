// Importing records (docs/specs/import.md). The browser holds the text and sends it with each
// request; the server keeps nothing between them and never takes rows from the browser.
import { api } from "../api";

export type Kind = "organizations" | "contacts" | "deals" | "products";
export type ValueField = "stage" | "status";

export type Mapping = {
  kind: Kind;
  columns: (string | null)[];
  amounts: "dot" | "comma";
  dates: "iso" | "dmy" | "mdy";
  values: Partial<Record<ValueField, Record<string, string>>>;
};

export type Outcome = "added" | "skipped" | "invalid";

export type PreviewRow = {
  line: number;
  outcome: Outcome;
  values: Record<string, unknown>;
  problem: { field: string | null; message: string } | null;
  same_as: number | null;
  note: string | null;
};

export type Counts = Record<Outcome, number>;

export type Preview = {
  columns: string[];
  /** Each column's first values, for mapping by hand. */
  examples: string[][];
  mapping: Mapping | null;
  settled: boolean;
  /** A Data Loader export, or a file the fixed rules settle: never offered to the model. */
  known: boolean;
  model: boolean;
  hints: string[];
  open: Partial<Record<ValueField, string[]>>;
  counts: Counts;
  rows: PreviewRow[];
};

export type Result = { counts: Counts; added: { line: number; id: number; name: string }[] };

/** The same limit as the server's: 1 MB of UTF-8. */
export const MAX_BYTES = 1024 * 1024;
export const TOO_LARGE = "This is over 1 MB. Split it into smaller files.";

export const KINDS: { value: Kind; label: string; path: string }[] = [
  { value: "organizations", label: "Organizations", path: "/organizations" },
  { value: "contacts", label: "Contacts", path: "/contacts" },
  { value: "deals", label: "Deals", path: "/deals" },
  { value: "products", label: "Products", path: "/products" },
];

/** The fields each kind can take, in the order the boxes offer them, as the server lists them. */
export const FIELDS: Record<Kind, string[]> = {
  organizations: ["name", "website", "industry", "notes"],
  contacts: [
    "name",
    "first_name",
    "last_name",
    "email",
    "phone",
    "mobile_phone",
    "job_title",
    "organization",
    "status",
  ],
  deals: ["name", "organization", "stage", "value", "probability", "close_date"],
  products: ["name", "description", "unit_price"],
};

export const FIELD_LABEL: Record<string, string> = {
  name: "Name",
  first_name: "First name",
  last_name: "Last name",
  email: "Email",
  phone: "Phone",
  mobile_phone: "Mobile phone",
  job_title: "Job title",
  organization: "Organization",
  status: "Status",
  website: "Website",
  industry: "Industry",
  notes: "Notes",
  stage: "Stage",
  value: "Value",
  probability: "Probability",
  close_date: "Close date",
  description: "Description",
  unit_price: "Unit price",
};

/** The field whose values a mapping can turn into Ordo's, and the values it can take. */
export const VALUE_FIELD: Partial<Record<Kind, ValueField>> = {
  deals: "stage",
  contacts: "status",
};
export const VALUE_CHOICES: Record<ValueField, { value: string; label: string }[]> = {
  stage: [
    { value: "new", label: "New" },
    { value: "qualified", label: "Qualified" },
    { value: "proposal", label: "Proposal" },
    { value: "negotiation", label: "Negotiation" },
    { value: "won", label: "Won" },
    { value: "lost", label: "Lost" },
  ],
  status: [
    { value: "lead", label: "Lead" },
    { value: "qualified", label: "Qualified" },
    { value: "customer", label: "Customer" },
  ],
};

export function bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function previewImport(text: string, kind?: Kind, mapping?: Mapping) {
  return api.post<Preview>("/import/preview", { text, kind, mapping });
}

export function askModel(text: string, kind?: Kind) {
  return api.post<{ mapping: Mapping }>("/import/plan", { text, kind });
}

export function commitImport(text: string, mapping: Mapping, expected: number) {
  return api.post<Result>("/import/commit", { text, mapping, expected });
}

/** The mapping with one column's field changed. A field goes to one column only, so a column
 * that had it before is left out. */
export function withColumn(mapping: Mapping, index: number, field: string | null): Mapping {
  const columns = mapping.columns.map((f, i) => {
    if (i === index) return field;
    return field !== null && f === field ? null : f;
  });
  return { ...mapping, columns };
}

/** The mapping with one stage or status, as the file writes it, matched to Ordo's. */
export function withValue(mapping: Mapping, which: ValueField, text: string, to: string): Mapping {
  const chosen = { ...mapping.values[which] };
  if (to) chosen[text] = to;
  else delete chosen[text];
  return { ...mapping, values: { ...mapping.values, [which]: chosen } };
}
