import { afterEach, describe, expect, it } from "vitest";
import { applyLanguage } from "../i18n";
import {
  atFor,
  columns,
  dayName,
  difference,
  isEmpty,
  parts,
  stopFor,
  type Day,
} from "./balanceSheet";

const day = (d: string, figures: Partial<Day> = {}): Day => ({
  day: d,
  cash_cents: 0,
  receivable_cents: 0,
  payable_cents: 0,
  tax_payable_cents: 0,
  owners_equity_cents: 0,
  profit_cents: 0,
  ...figures,
});

// A day like the sample data's early ones: Cash and Profit to date below zero, as the books have no
// opening balance.
const FEBRUARY = day("2026-02-28", {
  cash_cents: -273_700,
  receivable_cents: 378_000,
  payable_cents: 822_100,
  profit_cents: -717_800,
});
// Its end of October: everything above zero.
const OCTOBER = day("2026-10-31", {
  cash_cents: 3_236_500,
  receivable_cents: 1_564_800,
  payable_cents: 1_398_900,
  profit_cents: 3_402_400,
});
const TWELVE = [
  "2025-12-31",
  "2026-01-31",
  "2026-02-28",
  "2026-03-31",
  "2026-04-30",
  "2026-05-31",
  "2026-06-30",
  "2026-07-31",
  "2026-08-31",
  "2026-09-30",
  "2026-10-31",
  "2026-11-18",
].map((d) => day(d));

afterEach(() => applyLanguage("en"));

describe("the stop the address asks for", () => {
  it("is the month's last day for an `at` among the 11 months", () => {
    expect(stopFor(TWELVE, "2026-02")).toBe(2);
    expect(stopFor(TWELVE, "2025-12")).toBe(0);
  });

  it("is today for no `at`, today's month, or one outside the 12", () => {
    for (const at of [null, "", "2026-11", "2025-11", "2026-12", "soon", "2026-1"])
      expect(stopFor(TWELVE, at), String(at)).toBe(11);
  });

  it("writes the month for a month's end, and nothing for today", () => {
    expect(atFor(TWELVE, 2)).toBe("2026-02");
    expect(atFor(TWELVE, 11)).toBeNull();
    for (let i = 0; i < 12; i++) expect(stopFor(TWELVE, atFor(TWELVE, i))).toBe(i);
  });
});

describe("the columns", () => {
  it("keep each account where it belongs, with its sign, and add up each side", () => {
    const c = columns(FEBRUARY);
    expect(c.owns).toEqual([
      { key: "cash", cents: -273_700 },
      { key: "receivable", cents: 378_000 },
    ]);
    expect(c.owes).toEqual([
      { key: "payable", cents: 822_100 },
      { key: "tax_payable", cents: 0 },
      { key: "owners_equity", cents: 0 },
      { key: "profit", cents: -717_800 },
    ]);
    expect(c.ownsTotal).toBe(104_300);
    expect(c.owesTotal).toBe(104_300);
    expect(difference(FEBRUARY)).toBe(0);
  });

  it("show the difference when the two sides don't add up", () => {
    expect(difference(day("2026-02-28", { cash_cents: 12_000, payable_cents: 10_000 }))).toBe(
      2_000,
    );
    expect(difference(day("2026-02-28", { payable_cents: 500 }))).toBe(-500);
  });
});

describe("the bars' parts", () => {
  const total = (ps: { cents: number }[]) => ps.reduce((n, p) => n + p.cents, 0);

  it("move a figure below zero to the other side, under its own name, so both bars match", () => {
    const p = parts(FEBRUARY);
    expect(p.owns).toEqual([
      { key: "receivable", cents: 378_000 },
      { key: "loss", cents: 717_800 },
    ]);
    expect(p.owes).toEqual([
      { key: "payable", cents: 822_100 },
      { key: "overdrawn", cents: 273_700 },
    ]);
    expect(total(p.owns)).toBe(total(p.owes));
  });

  it("are the accounts themselves when every figure is above zero, a zero leaving no part", () => {
    const p = parts(OCTOBER);
    expect(p.owns.map((x) => x.key)).toEqual(["cash", "receivable"]);
    expect(p.owes.map((x) => x.key)).toEqual(["payable", "profit"]);
    expect(total(p.owns)).toBe(total(p.owes));
    expect([...p.owns, ...p.owes].every((x) => x.cents > 0)).toBe(true);
  });

  it("are none on a day with nothing in the books", () => {
    expect(parts(day("2026-01-31"))).toEqual({ owns: [], owes: [] });
  });
});

describe("the days' names", () => {
  it("name a month's end and today", () => {
    expect(dayName(TWELVE, 2)).toBe("End of February 2026");
    expect(dayName(TWELVE, 11)).toBe("Today, 18 Nov 2026");
  });

  it("in Turkish", () => {
    applyLanguage("tr");
    expect(dayName(TWELVE, 2)).toBe("Şubat 2026 sonu");
    expect(dayName(TWELVE, 11)).toBe("Bugün, 18 Kas 2026");
  });
});

it("is empty when no day has a figure", () => {
  expect(isEmpty(TWELVE)).toBe(true);
  expect(isEmpty([...TWELVE.slice(0, 11), OCTOBER])).toBe(false);
});
