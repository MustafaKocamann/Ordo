// The Balance sheet's rules: the stop the address asks for, the two columns, and the bars' parts.
import { dateLabel, monthYear } from "../format";
import { t } from "../i18n";

/** One day of `/api/accounting/balance-sheet`, each figure at the end of it. */
export type Day = {
  day: string;
  cash_cents: number;
  receivable_cents: number;
  payable_cents: number;
  tax_payable_cents: number;
  owners_equity_cents: number;
  profit_cents: number;
};

export type BalanceSheet = { on: string; days: Day[] };

/** A figure of the sheet: an account, or Profit to date. */
export type FigureKey =
  "cash" | "receivable" | "payable" | "tax_payable" | "owners_equity" | "profit";

/** A part of a bar: a figure, or one below zero moved to the other side. */
export type PartKey = FigureKey | "overdrawn" | "loss";

export type Figure = { key: FigureKey; cents: number };
export type Part = { key: PartKey; cents: number };

/** What the business owns, on the left, and what it owes and the owner's share, on the right. */
export const OWNS: FigureKey[] = ["cash", "receivable"];
export const OWES: FigureKey[] = ["payable", "tax_payable", "owners_equity", "profit"];

const cents = (d: Day, key: FigureKey) => d[`${key}_cents`];
const sum = (figures: { cents: number }[]) => figures.reduce((n, f) => n + f.cents, 0);
const month = (d: Day) => d.day.slice(0, 7);

/** The address's `at` (YYYY-MM) picks that month's last day; anything else picks today, the last. */
export function stopFor(days: Day[], at: string | null): number {
  const last = days.length - 1;
  const i = days.findIndex((d) => month(d) === at);
  return i === -1 ? last : i;
}

/** The `at` for a stop: its month, or nothing for today. */
export function atFor(days: Day[], index: number): string | null {
  return index === days.length - 1 ? null : month(days[index]);
}

/** Each side's figures with their signs as the books hold them, and each side's total. */
export function columns(d: Day) {
  const owns = OWNS.map((key) => ({ key, cents: cents(d, key) }));
  const owes = OWES.map((key) => ({ key, cents: cents(d, key) }));
  return { owns, owes, ownsTotal: sum(owns), owesTotal: sum(owes) };
}

/** What the business owns less what it owes and the owner's share: zero when the books balance. */
export function difference(d: Day): number {
  const c = columns(d);
  return c.ownsTotal - c.owesTotal;
}

/** A figure below zero, moved across: Cash below zero is owed, a loss takes from the owner. */
const MOVED: Partial<Record<FigureKey, PartKey>> = { cash: "overdrawn", profit: "loss" };

/**
 * The bars' parts, each above zero. A figure below zero moves to the other side, under a name that
 * says what it is (Overdrawn cash, Loss to date), so both bars add up to the same height; a zero
 * leaves no part. The moved parts come after the side's own.
 */
export function parts(d: Day): { owns: Part[]; owes: Part[] } {
  const side = (own: FigureKey[], other: FigureKey[]): Part[] => [
    ...own.filter((key) => cents(d, key) > 0).map((key) => ({ key, cents: cents(d, key) })),
    ...other
      .filter((key) => cents(d, key) < 0)
      .map((key) => ({ key: MOVED[key] ?? key, cents: -cents(d, key) })),
  ];
  return { owns: side(OWNS, OWES), owes: side(OWES, OWNS) };
}

/** "End of February 2026", or "Today, 18 Nov 2026" for the last stop. */
export function dayName(days: Day[], index: number): string {
  const d = days[index];
  return index === days.length - 1
    ? t("Today, {{date}}", { date: dateLabel(d.day) })
    : t("End of {{month}}", { month: monthYear(month(d)) });
}

/** Nothing to show: no day has a figure. */
export function isEmpty(days: Day[]): boolean {
  return days.every((d) => [...OWNS, ...OWES].every((key) => cents(d, key) === 0));
}
