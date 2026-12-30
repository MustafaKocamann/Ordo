// The books' words: each account's name and each entry's sentence, in the chosen language.
import { categoryLabel, CATEGORIES } from "../billing/bills/api";
import { fold } from "../format";
import { t } from "../i18n";
import type { Entry } from "./api";

const NAMED: Record<string, () => string> = {
  cash: () => t("Cash"),
  receivable: () => t("Receivable"),
  payable: () => t("Payable"),
  tax_payable: () => t("Tax payable"),
  owners_equity: () => t("Owner's equity"),
  revenue: () => t("Revenue"),
};

/** The chart of accounts, in its order: the backend's ACCOUNTS. */
export const ACCOUNTS = [...Object.keys(NAMED), ...CATEGORIES.map((c) => `expense_${c}`)];

/** The Journal's one group of accounts, Revenue and every expense: the backend's GROUPS. */
export const REVENUE_AND_EXPENSES = "revenue_and_expenses";

/** An expense account is named as its bill category, so no name is translated twice. */
export function accountName(key: string): string {
  if (key.startsWith("expense_")) return categoryLabel(key.slice("expense_".length));
  return NAMED[key]?.() ?? key;
}

/** One whole sentence for each event, so Turkish can word each one its own way. */
const SENTENCES: Record<string, (label: string) => string> = {
  invoice_issued: (label) => t("Invoice {{label}} issued", { label }),
  invoice_paid: (label) => t("Invoice {{label}} paid", { label }),
  bill_added: (label) => t("Bill {{label}} added", { label }),
  bill_paid: (label) => t("Bill {{label}} paid", { label }),
  invoice_issued_reversed: (label) => t("Reversed: invoice {{label}} issued", { label }),
  invoice_paid_reversed: (label) => t("Reversed: invoice {{label}} paid", { label }),
  bill_added_reversed: (label) => t("Reversed: bill {{label}} added", { label }),
  bill_paid_reversed: (label) => t("Reversed: bill {{label}} paid", { label }),
};

export function describe(entry: Pick<Entry, "event" | "source">): string {
  return SENTENCES[entry.event]?.(entry.source.label) ?? entry.source.label;
}

const words = (s: string) => fold(s).replace(/\s+/g, " ").trim();

/** The events whose sentence, without its label, holds the search: the server can't read them. */
export function eventsMatching(search: string): string[] {
  const q = words(search);
  if (!q) return [];
  return Object.entries(SENTENCES)
    .filter(([, sentence]) => words(sentence("")).includes(q))
    .map(([event]) => event);
}
