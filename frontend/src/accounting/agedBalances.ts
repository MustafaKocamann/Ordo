// Aged balances' rules: the view and the day the address asks for, the buckets, and a row's bar.
import { isValidDate } from "../crm/deals/api";
import { today } from "../format";
import { t } from "../i18n";

/** The five buckets, from calm to alarm: by how many days a document is past its due date. */
export const BUCKETS = [
  "not_due",
  "days_1_30",
  "days_31_60",
  "days_61_90",
  "days_over_90",
] as const;
export type BucketKey = (typeof BUCKETS)[number];

export type AgedDocument = {
  kind: "invoice" | "bill";
  id: number;
  label: string;
  issue_date: string;
  due_date: string;
  days_overdue: number;
  bucket: BucketKey;
  amount_cents: number;
};

export type Figures = { buckets: Record<BucketKey, number>; total_cents: number };

/** An organization (or `none`, whose organization was deleted) or a supplier, and what it owes. */
export type AgedRow = Figures & {
  key: string;
  name: string | null;
  organization_id: number | null;
  documents: AgedDocument[];
};

export type AgedView = { rows: AgedRow[]; totals: Figures };

/** `/api/accounting/aged-balances`: both views at the end of `on`. */
export type AgedBalances = { on: string; receivable: AgedView; payable: AgedView };

export type View = "receivable" | "payable";

/** The books start in the year 1000, as every report's earliest day does. */
const EARLIEST = "1000-01-01";

/** `?view=payable` is what we owe; anything else is what customers owe us. */
export function viewFor(param: string | null): View {
  return param === "payable" ? "payable" : "receivable";
}

/** `?on=` a day up to today; a missing, bad or later one, or one before the year 1000, is today. */
export function dayFor(param: string | null, now: string = today()): string {
  return param && isValidDate(param) && param >= EARLIEST && param <= now ? param : now;
}

/** Writes the view: nothing for Receivable. */
export function writeView(address: URLSearchParams, view: View) {
  if (view === "receivable") address.delete("view");
  else address.set("view", view);
}

/** Writes the day: nothing for today, and nothing for a day the page wouldn't show. */
export function writeDay(address: URLSearchParams, day: string, now: string = today()) {
  if (dayFor(day, now) === now) address.delete("on");
  else address.set("on", day);
}

export function bucketName(key: BucketKey): string {
  return {
    not_due: () => t("Not yet due"),
    days_1_30: () => t("1–30 days"),
    days_31_60: () => t("31–60 days"),
    days_61_90: () => t("61–90 days"),
    days_over_90: () => t("More than 90 days"),
  }[key]();
}

/** A row's name; the invoices whose organization was deleted have none. */
export function rowName(row: AgedRow): string {
  return row.name ?? t("No organization");
}

/** A row's bar: its buckets above zero, in order. */
export function barParts(f: Figures): { key: BucketKey; cents: number }[] {
  return BUCKETS.filter((key) => f.buckets[key] > 0).map((key) => ({ key, cents: f.buckets[key] }));
}

/** The longest row's bar, which every bar is drawn against so their lengths compare. A bucket below
 * zero (paid ahead) draws nothing, so a bar can be longer than its row's total. */
export function longest(view: AgedView): number {
  const length = (f: Figures) => barParts(f).reduce((sum, p) => sum + p.cents, 0);
  return Math.max(0, ...view.rows.map(length));
}
