import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { categoryLabel, CATEGORIES } from "../billing/bills/api";
import { applyLanguage } from "../i18n";
import type { Entry } from "./api";
import { ACCOUNTS, accountName, describe as describeEntry, eventsMatching } from "./words";

afterEach(() => applyLanguage("en"));

const NAMED = [
  ["cash", "Cash", "Kasa"],
  ["receivable", "Receivable", "Alacaklar"],
  ["payable", "Payable", "Borçlar"],
  ["tax_payable", "Tax payable", "Ödenecek vergi"],
  ["owners_equity", "Owner's equity", "Özkaynak"],
  ["revenue", "Revenue", "Gelir"],
] as const;

const entry = (event: string, kind: "invoice" | "bill", label: string): Entry => ({
  id: 7,
  entry_date: "2026-11-01",
  event,
  reverses_id: event.endsWith("_reversed") ? 6 : null,
  created_at: "2026-11-01T10:00:00",
  created_by: null,
  lines: [],
  source: { kind, id: 4, label, exists: true },
});

const SENTENCES = [
  ["invoice_issued", "Invoice INV-0004 issued", "INV-0004 nolu fatura kesildi"],
  ["invoice_paid", "Invoice INV-0004 paid", "INV-0004 nolu fatura ödendi"],
  ["bill_added", "Bill Crown CPP-3 added", "Crown CPP-3 gider faturası eklendi"],
  ["bill_paid", "Bill Crown CPP-3 paid", "Crown CPP-3 gider faturası ödendi"],
  [
    "invoice_issued_reversed",
    "Reversed: invoice INV-0004 issued",
    "Geri alındı: INV-0004 nolu fatura kesildi",
  ],
  [
    "invoice_paid_reversed",
    "Reversed: invoice INV-0004 paid",
    "Geri alındı: INV-0004 nolu fatura ödendi",
  ],
  [
    "bill_added_reversed",
    "Reversed: bill Crown CPP-3 added",
    "Geri alındı: Crown CPP-3 gider faturası eklendi",
  ],
  [
    "bill_paid_reversed",
    "Reversed: bill Crown CPP-3 paid",
    "Geri alındı: Crown CPP-3 gider faturası ödendi",
  ],
] as const;

const PAID = ["invoice_paid", "bill_paid", "invoice_paid_reversed", "bill_paid_reversed"];

describe("account names", () => {
  it("lists the sixteen accounts in the chart's order", () => {
    expect(ACCOUNTS).toEqual([
      ...NAMED.map(([key]) => key),
      ...CATEGORIES.map((c) => `expense_${c}`),
    ]);
  });

  it("lists the backend's chart of accounts, in its order", () => {
    // journal.py's ACCOUNTS: the keys the API and the entries use (REVIEW.md, the Journal's M5).
    const source = readFileSync(
      join(__dirname, "..", "..", "..", "backend", "ordo", "accounting", "journal.py"),
      "utf8",
    );
    const block = /^ACCOUNTS: tuple\[str, \.\.\.\] = \(([^)]*)\)/m.exec(source)?.[1] ?? "";
    const keys = [...block.matchAll(/"(\w+)"/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(10);
    expect(ACCOUNTS).toEqual(keys);
  });

  it.each(NAMED)("names %s in English and Turkish", (key, en, tr) => {
    expect(accountName(key)).toBe(en);
    applyLanguage("tr");
    expect(accountName(key)).toBe(tr);
  });

  it("names each expense account as its bill category, in both languages", () => {
    for (const category of CATEGORIES) {
      expect(accountName(`expense_${category}`)).toBe(categoryLabel(category));
    }
    expect(accountName("expense_rent")).toBe("Rent");
    applyLanguage("tr");
    for (const category of CATEGORIES) {
      expect(accountName(`expense_${category}`)).toBe(categoryLabel(category));
    }
    expect(accountName("expense_rent")).toBe("Kira");
  });
});

describe("entry sentences", () => {
  it.each(SENTENCES)("words %s in English and Turkish", (event, en, tr) => {
    const kind = event.startsWith("invoice") ? "invoice" : "bill";
    const label = kind === "invoice" ? "INV-0004" : "Crown CPP-3";
    expect(describeEntry(entry(event, kind, label))).toBe(en);
    applyLanguage("tr");
    expect(describeEntry(entry(event, kind, label))).toBe(tr);
  });
});

describe("events a search names", () => {
  it("finds the paid events and their reversals by a word of their sentence", () => {
    expect(eventsMatching("paid").sort()).toEqual([...PAID].sort());
    expect(eventsMatching("  PAID ").sort()).toEqual([...PAID].sort());
    expect(eventsMatching("reversed")).toHaveLength(4);
    expect(eventsMatching("bill added").sort()).toEqual(["bill_added", "bill_added_reversed"]);
  });

  it("finds none for a blank search or a word no sentence holds", () => {
    expect(eventsMatching("")).toEqual([]);
    expect(eventsMatching("   ")).toEqual([]);
    expect(eventsMatching("Allied")).toEqual([]);
  });

  it("reads the Turkish sentences in Turkish, with İ, ı and i alike", () => {
    applyLanguage("tr");
    expect(eventsMatching("ödendi").sort()).toEqual([...PAID].sort());
    expect(eventsMatching("ÖDENDİ").sort()).toEqual([...PAID].sort());
    expect(eventsMatching("odendı").sort()).toEqual([...PAID].sort());
    expect(eventsMatching("paid")).toEqual([]);
  });
});
