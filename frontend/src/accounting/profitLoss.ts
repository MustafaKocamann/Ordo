// Profit and loss's periods and figures: what the page reads from the address, which months a
// period holds, and how a figure changed from the period before. Pure, so the rules are tested
// on their own (profitLoss.test.ts).

export type Kind = "month" | "quarter" | "year";
/** A month (index 1–12), a quarter (1–4) or a year (index 1). */
export type Period = { kind: Kind; year: number; index: number };
/** One month of the API's answer. */
export type MonthFigures = {
  month: string;
  revenue_cents: number;
  expenses: Record<string, number>;
};
export type Totals = {
  revenue: number;
  expenses: Record<string, number>;
  totalExpenses: number;
  profit: number;
};
export type MonthTotals = Totals & { month: string };
export type Change = { kind: "percent"; value: number } | { kind: "new" } | { kind: "none" };

export const KINDS: Kind[] = ["month", "quarter", "year"];
const PATTERN: Record<Kind, RegExp> = {
  month: /^(\d{4})-(0[1-9]|1[0-2])$/,
  quarter: /^(\d{4})-Q([1-4])$/,
  year: /^(\d{4})$/,
};

const two = (n: number) => String(n).padStart(2, "0");
/** A year in four digits, so the month before January 1000 is `0999-12`, not `999-12`. */
const four = (n: number) => String(n).padStart(4, "0");

/** The period of the given kind that holds today. */
function current(kind: Kind, today: string): Period {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  if (kind === "month") return { kind, year: y, index: m };
  if (kind === "quarter") return { kind, year: y, index: Math.ceil(m / 3) };
  return { kind, year: y, index: 1 };
}

/** Months since year 0, of a period's first month, so periods compare as numbers. */
function start(p: Period): number {
  const perMonth = { month: 1, quarter: 3, year: 12 }[p.kind];
  return p.year * 12 + (p.index - 1) * perMonth;
}

/**
 * The address writes a year in four digits, so the earliest period starts in January 1000. Earlier
 * stops there, and the table asks for no month before it (M4: the server refused `999-01`).
 */
const FIRST_YEAR = 1000;

/** Whether the period is the earliest of its kind, the one that starts in January 1000. */
export const isFirst = (p: Period) => p.year === FIRST_YEAR && p.index === 1;

/**
 * `?period=&at=`: an unknown kind is a month; a missing, bad, earlier than the year 1000 or later
 * `at` is today's period.
 */
export function parsePeriod(
  params: { period?: string | null; at?: string | null },
  today: string,
): Period {
  if (!KINDS.includes(params.period as Kind)) return current("month", today);
  const kind = params.period as Kind;
  const now = current(kind, today);
  const match = PATTERN[kind].exec(params.at ?? "");
  if (!match || Number(match[1]) < FIRST_YEAR) return now;
  const p: Period = { kind, year: Number(match[1]), index: kind === "year" ? 1 : Number(match[2]) };
  return start(p) > start(now) ? now : p;
}

/** How the address writes a period: 2026-03, 2026-Q1, 2026. */
export function key(p: Period): string {
  if (p.kind === "month") return `${four(p.year)}-${two(p.index)}`;
  if (p.kind === "quarter") return `${four(p.year)}-Q${p.index}`;
  return four(p.year);
}

const PER_YEAR: Record<Kind, number> = { month: 12, quarter: 4, year: 1 };

function step(p: Period, by: number): Period {
  const n = p.year * PER_YEAR[p.kind] + (p.index - 1) + by;
  return {
    kind: p.kind,
    year: Math.floor(n / PER_YEAR[p.kind]),
    index: (n % PER_YEAR[p.kind]) + 1,
  };
}

export const previous = (p: Period) => step(p, -1);
export const next = (p: Period) => step(p, 1);

export type Range = { from: string; to: string };

/** The chart's months: the 12 ending with today's. */
export function chartRange(today: string): Range {
  const now = current("month", today);
  return { from: key(step(now, -11)), to: key(now) };
}

/**
 * The table's months: the period before's first to the period's last, so at most 24. Before the
 * earliest period there are none, so its period before counts as nothing.
 */
export function tableRange(p: Period): Range {
  return { from: monthsOf(isFirst(p) ? p : previous(p))[0], to: monthsOf(p).at(-1)! };
}

export function isCurrent(p: Period, today: string): boolean {
  return start(p) === start(current(p.kind, today));
}

/** The period of another kind around this one's last month, never after today's. */
export function toKind(p: Period, kind: Kind, today: string): Period {
  const last = start(p) + 12 / PER_YEAR[p.kind] - 1;
  const months = Math.min(last, start(current("month", today)));
  const month = `${Math.floor(months / 12)}-${two((months % 12) + 1)}-01`;
  return current(kind, month);
}

/** The period's months, as YYYY-MM. */
export function monthsOf(p: Period): string[] {
  const first = start(p);
  return Array.from({ length: 12 / PER_YEAR[p.kind] }, (_, i) => {
    const n = first + i;
    return `${four(Math.floor(n / 12))}-${two((n % 12) + 1)}`;
  });
}

export function firstDay(p: Period): string {
  return `${monthsOf(p)[0]}-01`;
}

export function lastDay(p: Period): string {
  const last = monthsOf(p).at(-1)!;
  const days = new Date(
    Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)), 0),
  ).getUTCDate();
  return `${last}-${two(days)}`;
}

/** The period's figures in cents, from the months loaded; a month not loaded counts as nothing. */
export function sum(rows: MonthFigures[], p: Period): Totals {
  const months = new Set(monthsOf(p));
  const expenses: Record<string, number> = {};
  let revenue = 0;
  for (const row of rows) {
    if (!months.has(row.month)) continue;
    revenue += row.revenue_cents;
    for (const [category, cents] of Object.entries(row.expenses))
      expenses[category] = (expenses[category] ?? 0) + cents;
  }
  const totalExpenses = Object.values(expenses).reduce((a, b) => a + b, 0);
  return { revenue, expenses, totalExpenses, profit: revenue - totalExpenses };
}

/** Each month's own figures, as `sum` gives a period's. */
export function byMonth(rows: MonthFigures[]): MonthTotals[] {
  return rows.map((r) => ({
    month: r.month,
    ...sum([r], {
      kind: "month",
      year: Number(r.month.slice(0, 4)),
      index: Number(r.month.slice(5)),
    }),
  }));
}

/** Nothing earned or spent in any of the months. */
export const isEmpty = (rows: MonthFigures[]) =>
  rows.every((r) => r.revenue_cents === 0 && Object.values(r.expenses).every((c) => c === 0));

/** The change from the period before, as a share of its size: "new" from nothing, none from none. */
export function change(now: number, before: number): Change {
  if (before === 0) return now === 0 ? { kind: "none" } : { kind: "new" };
  return { kind: "percent", value: (now - before) / Math.abs(before) };
}

/** Profit as a share of revenue, or null with no revenue. */
export function margin(revenue: number, profit: number): number | null {
  return revenue === 0 ? null : profit / revenue;
}

/** The margin's change in percentage points, to one decimal, or null if either has no revenue. */
export function marginChange(
  now: Pick<Totals, "revenue" | "profit">,
  before: Pick<Totals, "revenue" | "profit">,
): number | null {
  const a = margin(now.revenue, now.profit);
  const b = margin(before.revenue, before.profit);
  return a === null || b === null ? null : Math.round((a - b) * 1000) / 10;
}

/** Each unit a short amount is written in, in cents, largest first: Turkish has billions. */
const UNITS = [100_000_000_000, 100_000_000, 100_000, 100];

/** Whether a tick reads whole in its own unit: $500 or $500k, never $1.5k, $1.5M or "$1,5 Mr". */
function whole(cents: number): boolean {
  const size = Math.abs(cents);
  return size % (UNITS.find((unit) => size >= unit) ?? 100) === 0;
}

/**
 * The money axis's ticks, in cents: a step of 1, 2 or 5 times a power of ten dollars, the
 * smallest that needs at most `most` ticks, each whole in its unit, with $0 among them. Recharts'
 * own steps can be 3.5k, which gave `$10.5k` (U3).
 */
export function moneyTicks(values: number[], most = 6): number[] {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  if (low === high) return [0];
  for (let power = 100; ; power *= 10)
    for (const times of [1, 2, 5]) {
      const step = times * power;
      const first = Math.floor(low / step) * step;
      const count = (Math.ceil(high / step) * step - first) / step + 1;
      if (count > most) continue;
      // `+ 0` turns -0 into 0.
      const ticks = Array.from({ length: count }, (_, i) => first + i * step + 0);
      if (ticks.every(whole)) return ticks;
    }
}
