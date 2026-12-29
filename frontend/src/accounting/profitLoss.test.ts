import { describe, expect, it } from "vitest";
import { moneyShort } from "../format";

import {
  byMonth,
  change,
  chartRange,
  firstDay,
  isCurrent,
  isEmpty,
  isFirst,
  key,
  lastDay,
  margin,
  marginChange,
  moneyTicks,
  monthsOf,
  next,
  parsePeriod,
  previous,
  sum,
  tableRange,
  toKind,
  type Period,
} from "./profitLoss";

const TODAY = "2026-11-18";
const month = (year: number, index: number): Period => ({ kind: "month", year, index });
const quarter = (year: number, index: number): Period => ({ kind: "quarter", year, index });
const year = (y: number): Period => ({ kind: "year", year: y, index: 1 });

describe("parsePeriod", () => {
  it.each([
    [{}, month(2026, 11)],
    [{ period: "month", at: "2026-03" }, month(2026, 3)],
    [{ period: "quarter", at: "2026-Q2" }, quarter(2026, 2)],
    [{ period: "year", at: "2025" }, year(2025)],
    [{ period: "quarter" }, quarter(2026, 4)],
    [{ period: "year" }, year(2026)],
  ])("reads %o", (params, expected) => {
    expect(parsePeriod(params, TODAY)).toEqual(expected);
  });

  it.each([
    [{ period: "week", at: "2026-03" }, month(2026, 11)],
    [{ period: "month", at: "2026-13" }, month(2026, 11)],
    [{ period: "month", at: "March" }, month(2026, 11)],
    [{ period: "quarter", at: "2026-Q5" }, quarter(2026, 4)],
    [{ period: "quarter", at: "2026-03" }, quarter(2026, 4)],
    [{ period: "year", at: "26" }, year(2026)],
  ])("falls back to the current period for %o", (params, expected) => {
    expect(parsePeriod(params, TODAY)).toEqual(expected);
  });

  it.each([
    [{ period: "month", at: "2026-12" }, month(2026, 11)],
    [{ period: "quarter", at: "2027-Q1" }, quarter(2026, 4)],
    [{ period: "year", at: "2027" }, year(2026)],
  ])("falls back to the current period for one after today, %o", (params, expected) => {
    expect(parsePeriod(params, TODAY)).toEqual(expected);
  });

  it.each([
    [{ period: "month", at: "0999-05" }, month(2026, 11)],
    [{ period: "quarter", at: "0999-Q2" }, quarter(2026, 4)],
    [{ period: "year", at: "0999" }, year(2026)],
  ])("falls back to the current period for one before the year 1000, %o", (params, expected) => {
    expect(parsePeriod(params, TODAY)).toEqual(expected);
  });

  it.each([
    [{ period: "month", at: "1000-01" }, month(1000, 1)],
    [{ period: "quarter", at: "1000-Q1" }, quarter(1000, 1)],
    [{ period: "year", at: "1000" }, year(1000)],
  ])("reads the earliest period, %o", (params, expected) => {
    expect(parsePeriod(params, TODAY)).toEqual(expected);
  });
});

describe("the earliest period", () => {
  it.each([month(1000, 1), quarter(1000, 1), year(1000)])(
    "is the one from January 1000, %o",
    (p) => {
      expect(isFirst(p)).toBe(true);
    },
  );

  it.each([month(1000, 2), quarter(1000, 2), year(1001), month(2026, 11)])("isn't %o", (p) => {
    expect(isFirst(p)).toBe(false);
  });

  it("has a period before written in four digits, as every key and month is", () => {
    expect(key(previous(month(1000, 1)))).toBe("0999-12");
    expect(key(previous(quarter(1000, 1)))).toBe("0999-Q4");
    expect(key(previous(year(1000)))).toBe("0999");
    expect(monthsOf(previous(month(1000, 1)))).toEqual(["0999-12"]);
  });
});

describe("stepping", () => {
  it.each([
    [month(2026, 1), month(2025, 12)],
    [month(2026, 7), month(2026, 6)],
    [quarter(2026, 1), quarter(2025, 4)],
    [quarter(2026, 3), quarter(2026, 2)],
    [year(2026), year(2025)],
  ])("before %o is %o, and after it again", (p, before) => {
    expect(previous(p)).toEqual(before);
    expect(next(before)).toEqual(p);
  });

  it("knows the current period of each kind", () => {
    expect(isCurrent(month(2026, 11), TODAY)).toBe(true);
    expect(isCurrent(month(2026, 10), TODAY)).toBe(false);
    expect(isCurrent(quarter(2026, 4), TODAY)).toBe(true);
    expect(isCurrent(quarter(2026, 3), TODAY)).toBe(false);
    expect(isCurrent(year(2026), TODAY)).toBe(true);
    expect(isCurrent(year(2025), TODAY)).toBe(false);
  });

  it.each([
    [month(2026, 5), "quarter", quarter(2026, 2)],
    [month(2026, 5), "year", year(2026)],
    [quarter(2025, 4), "month", month(2025, 12)],
    [year(2025), "quarter", quarter(2025, 4)],
    [year(2025), "month", month(2025, 12)],
    [year(2026), "month", month(2026, 11)],
    [quarter(2026, 4), "month", month(2026, 11)],
  ] as const)("%o as a %s is %o, never after today", (p, kind, expected) => {
    expect(toKind(p, kind, TODAY)).toEqual(expected);
  });

  it.each([
    [month(2026, 3), "2026-03"],
    [quarter(2026, 4), "2026-Q4"],
    [year(2026), "2026"],
  ])("writes %o as %s, which parsePeriod reads back", (p, text) => {
    expect(key(p)).toBe(text);
    expect(parsePeriod({ period: p.kind, at: text }, "2027-06-01")).toEqual(p);
  });
});

describe("months and days", () => {
  it("lists a period's months", () => {
    expect(monthsOf(month(2026, 3))).toEqual(["2026-03"]);
    expect(monthsOf(quarter(2025, 4))).toEqual(["2025-10", "2025-11", "2025-12"]);
    expect(monthsOf(year(2026))).toHaveLength(12);
    expect(monthsOf(year(2026))[0]).toBe("2026-01");
    expect(monthsOf(year(2026))[11]).toBe("2026-12");
  });

  it.each([
    [month(2024, 2), "2024-02-01", "2024-02-29"],
    [month(2026, 2), "2026-02-01", "2026-02-28"],
    [month(2026, 4), "2026-04-01", "2026-04-30"],
    [quarter(2026, 1), "2026-01-01", "2026-03-31"],
    [quarter(2025, 4), "2025-10-01", "2025-12-31"],
    [year(2026), "2026-01-01", "2026-12-31"],
  ])("%o runs from %s to %s", (p, first, last) => {
    expect(firstDay(p)).toBe(first);
    expect(lastDay(p)).toBe(last);
  });
});

describe("sum", () => {
  const rows = [
    { month: "2026-01", revenue_cents: 10_000, expenses: { rent: 4_000, shipping: 0 } },
    { month: "2026-02", revenue_cents: 20_000, expenses: { rent: 4_000, shipping: 1_500 } },
    { month: "2026-03", revenue_cents: 0, expenses: { rent: 4_000, shipping: 0 } },
    { month: "2026-04", revenue_cents: 99_999, expenses: { rent: 99_999, shipping: 0 } },
  ];

  it("adds up a period's months, and only those", () => {
    expect(sum(rows, quarter(2026, 1))).toEqual({
      revenue: 30_000,
      expenses: { rent: 12_000, shipping: 1_500 },
      totalExpenses: 13_500,
      profit: 16_500,
    });
  });

  it("gives a loss as a negative profit", () => {
    expect(sum(rows, month(2026, 3)).profit).toBe(-4_000);
  });

  it("is zero for a period with no months loaded", () => {
    expect(sum(rows, month(2025, 6))).toEqual({
      revenue: 0,
      expenses: {},
      totalExpenses: 0,
      profit: 0,
    });
  });
});

describe("change", () => {
  it.each([
    [150, 100, { kind: "percent", value: 0.5 }],
    [50, 100, { kind: "percent", value: -0.5 }],
    [0, 100, { kind: "percent", value: -1 }],
    [100, 100, { kind: "percent", value: 0 }],
    [100, 0, { kind: "new" }],
    [0, 0, { kind: "none" }],
  ] as const)("from %d after %d is %o", (now, before, expected) => {
    expect(change(now, before)).toEqual(expected);
  });

  it("measures from a negative amount by its size", () => {
    expect(change(-50, -100)).toEqual({ kind: "percent", value: 0.5 });
  });
});

describe("margin", () => {
  it("is profit as a share of revenue, and none without revenue", () => {
    expect(margin(10_000, 2_500)).toBe(0.25);
    expect(margin(10_000, -5_000)).toBe(-0.5);
    expect(margin(0, -4_000)).toBeNull();
  });

  it("changes by points, and has no change without revenue in either period", () => {
    expect(
      marginChange({ revenue: 10_000, profit: 3_000 }, { revenue: 10_000, profit: 2_000 }),
    ).toBe(10);
    expect(
      marginChange({ revenue: 10_000, profit: 1_000 }, { revenue: 20_000, profit: 4_000 }),
    ).toBe(-10);
    expect(
      marginChange({ revenue: 10_000, profit: 1_000 }, { revenue: 0, profit: -500 }),
    ).toBeNull();
    expect(marginChange({ revenue: 0, profit: 0 }, { revenue: 10_000, profit: 1_000 })).toBeNull();
  });
});

describe("the months asked for", () => {
  it("are the 12 ending with today's month for the chart", () => {
    expect(chartRange(TODAY)).toEqual({ from: "2025-12", to: "2026-11" });
    expect(chartRange("2026-12-31")).toEqual({ from: "2026-01", to: "2026-12" });
  });

  it.each([
    [month(2026, 1), { from: "2025-12", to: "2026-01" }],
    [quarter(2026, 1), { from: "2025-10", to: "2026-03" }],
    [year(2020), { from: "2019-01", to: "2020-12" }],
  ])("for the table of %o are %o, the period before included", (p, expected) => {
    expect(tableRange(p)).toEqual(expected);
  });

  it.each([
    [month(1000, 1), { from: "1000-01", to: "1000-01" }],
    [quarter(1000, 1), { from: "1000-01", to: "1000-03" }],
    [year(1000), { from: "1000-01", to: "1000-12" }],
    [month(1000, 2), { from: "1000-01", to: "1000-02" }],
  ])("for the table of %o start no earlier than January 1000", (p, expected) => {
    expect(tableRange(p)).toEqual(expected);
  });
});

describe("each month's figures", () => {
  const rows = [
    { month: "2026-10", revenue_cents: 0, expenses: { rent: 0, software: 0 } },
    { month: "2026-11", revenue_cents: 9_000, expenses: { rent: 5_000, software: 6_000 } },
  ];

  it("are summed month by month, a loss included", () => {
    expect(byMonth(rows)).toEqual([
      {
        month: "2026-10",
        revenue: 0,
        expenses: { rent: 0, software: 0 },
        totalExpenses: 0,
        profit: 0,
      },
      {
        month: "2026-11",
        revenue: 9_000,
        expenses: { rent: 5_000, software: 6_000 },
        totalExpenses: 11_000,
        profit: -2_000,
      },
    ]);
  });

  it("are empty only when no month has revenue or an expense", () => {
    expect(isEmpty(rows.slice(0, 1))).toBe(true);
    expect(isEmpty(rows)).toBe(false);
    expect(isEmpty([{ month: "2026-10", revenue_cents: 0, expenses: { rent: -1 } }])).toBe(false);
  });
});

describe("the money axis's ticks", () => {
  const k = (dollars: number) => dollars * 100_000;
  it.each([
    ["-$12k to $21k, which gave $10.5k", [k(-12), k(21)], [k(-20), k(-10), 0, k(10), k(20), k(30)]],
    ["the sample year's -$9k to $27k", [k(-9), k(27)], [k(-10), 0, k(10), k(20), k(30)]],
    ["all above zero", [k(1), k(3.8)], [0, k(1), k(2), k(3), k(4)]],
    ["all below zero", [k(-4.5), k(-0.1)], [k(-5), k(-4), k(-3), k(-2), k(-1), 0]],
    ["under $1k", [0, 80_000], [0, 20_000, 40_000, 60_000, 80_000]],
    ["$0 to $1.2M, where $1.5M would be a half", [0, k(1200)], [0, k(1000), k(2000)]],
    ["$0 to $1M", [0, k(1000)], [0, k(200), k(400), k(600), k(800), k(1000)]],
  ])("for %s are round", (_, values, expected) => {
    expect(moneyTicks(values)).toEqual(expected);
  });

  it("are just $0 when everything is zero", () => {
    expect(moneyTicks([0, 0])).toEqual([0]);
  });

  it.each([
    [k(-12.3), k(21.7)],
    [k(-0.35), k(1.05)],
    [3_333, 777_777],
    [k(-999), k(1)],
    [0, k(7_654)],
    [k(-1.5), k(10.5)],
    [0, k(1_200_000)],
  ])("from %i to %i hold $0 and both ends, at most six, each whole in its unit", (low, high) => {
    const ticks = moneyTicks([low, 0, high]);
    expect(ticks).toContain(0);
    expect(ticks.length).toBeLessThanOrEqual(6);
    expect(ticks[0]).toBeLessThanOrEqual(low);
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(high);
    const step = ticks[1] - ticks[0];
    ticks.forEach((t, i) => expect(t).toBe(ticks[0] + i * step));
    for (const t of ticks) {
      expect(moneyShort(t, "en")).toMatch(/^-?\$\d+[kM]?$/);
      expect(moneyShort(t, "tr")).not.toMatch(/,/);
    }
  });
});
