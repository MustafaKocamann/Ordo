import { afterEach, describe, expect, it } from "vitest";
import { applyLanguage } from "../i18n";
import {
  barParts,
  BUCKETS,
  bucketName,
  dayFor,
  longest,
  rowName,
  viewFor,
  writeDay,
  writeView,
  type AgedRow,
  type Figures,
} from "./agedBalances";

afterEach(() => applyLanguage("en"));

const TODAY = "2026-11-18";

const figures = (buckets: Partial<Figures["buckets"]> = {}): Figures => {
  const all = {
    not_due: 0,
    days_1_30: 0,
    days_31_60: 0,
    days_61_90: 0,
    days_over_90: 0,
    ...buckets,
  };
  return { buckets: all, total_cents: Object.values(all).reduce((n, c) => n + c, 0) };
};

const row = (name: string | null, buckets: Partial<Figures["buckets"]> = {}): AgedRow => ({
  key: name ?? "none",
  name,
  organization_id: null,
  documents: [],
  ...figures(buckets),
});

describe("the address", () => {
  it("reads the view, Receivable unless it says payable", () => {
    expect(viewFor("payable")).toBe("payable");
    for (const v of [null, "", "receivable", "PAYABLE", "both"])
      expect(viewFor(v)).toBe("receivable");
  });

  it("reads the day, today unless it's a real day up to today from the year 1000", () => {
    expect(dayFor("2026-10-03", TODAY)).toBe("2026-10-03");
    expect(dayFor(TODAY, TODAY)).toBe(TODAY);
    expect(dayFor("1000-01-01", TODAY)).toBe("1000-01-01");
    for (const bad of [null, "", "soon", "2026-02-30", "2026-11-19", "0999-12-31", "2026-1-3"])
      expect(dayFor(bad, TODAY)).toBe(TODAY);
  });

  it("writes nothing for Receivable and for today", () => {
    const address = new URLSearchParams("view=payable&on=2026-10-03");
    writeView(address, "receivable");
    writeDay(address, TODAY, TODAY);
    expect(address.toString()).toBe("");
    writeView(address, "payable");
    writeDay(address, "2026-09-30", TODAY);
    expect(address.toString()).toBe("view=payable&on=2026-09-30");
    // A day the page wouldn't show (cleared, or after today) is today.
    writeDay(address, "", TODAY);
    expect(address.get("on")).toBeNull();
    address.set("on", "2026-09-30");
    writeDay(address, "2026-12-01", TODAY);
    expect(address.get("on")).toBeNull();
  });
});

describe("the buckets", () => {
  it("go from not yet due to more than 90 days, in both languages", () => {
    expect(BUCKETS.map(bucketName)).toEqual([
      "Not yet due",
      "1–30 days",
      "31–60 days",
      "61–90 days",
      "More than 90 days",
    ]);
    applyLanguage("tr");
    expect(BUCKETS.map(bucketName)).toEqual([
      "Vadesi gelmemiş",
      "1–30 gün",
      "31–60 gün",
      "61–90 gün",
      "90 günden fazla",
    ]);
  });

  it("make a bar of the buckets above zero, in order", () => {
    expect(barParts(figures({ days_over_90: 5, not_due: 2, days_31_60: 0 }))).toEqual([
      { key: "not_due", cents: 2 },
      { key: "days_over_90", cents: 5 },
    ]);
    expect(barParts(figures())).toEqual([]);
  });
});

describe("the rows", () => {
  it("draw every bar against the longest row", () => {
    const view = {
      rows: [row("A", { not_due: 300 }), row("B", { days_1_30: 900, days_61_90: 100 })],
      totals: figures(),
    };
    expect(longest(view)).toBe(1_000);
    expect(longest({ rows: [], totals: figures() })).toBe(0);
    // A paid-ahead bucket draws nothing, so the bar is longer than the row's total.
    const ahead = { rows: [...view.rows, row("C", { not_due: -500, days_over_90: 1_200 })] };
    expect(longest({ ...ahead, totals: figures() })).toBe(1_200);
  });

  it("name the invoices whose organization was deleted", () => {
    expect(rowName(row("Alder & Finch"))).toBe("Alder & Finch");
    expect(rowName(row(null))).toBe("No organization");
    applyLanguage("tr");
    expect(rowName(row(null))).toBe("Kuruluş yok");
  });
});
