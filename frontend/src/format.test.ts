import { afterEach, describe, expect, it, vi } from "vitest";
import cases from "../../shared/cases.json";
import {
  ago,
  centsToInput,
  compareText,
  dateLabel,
  fold,
  followUpState,
  lateLabel,
  longDate,
  money,
  moneyShort,
  monthLabel,
  monthName,
  monthYear,
  percent,
  price,
  setToday,
  shortDay,
  toCents,
} from "./format";
import { applyLanguage } from "./i18n";

const FORMATS: Record<string, (input: never, l: "tr") => string> = {
  money,
  moneyShort,
  dateLabel,
  shortDay,
  longDate,
  monthLabel,
  monthName,
  monthYear,
  percent,
  price,
};

describe("Turkish formats", () => {
  afterEach(() => applyLanguage("en"));

  it.each(cases.display_tr)("$fn($input) is $text", ({ fn, input, text }) => {
    expect(FORMATS[fn](input as never, "tr")).toBe(text);
  });

  it("follows the chosen language when none is passed", () => {
    applyLanguage("tr");
    expect(money(1250000)).toBe("$12.500");
    applyLanguage("en");
    expect(money(1250000)).toBe("$12,500");
  });

  it("says how late and how long ago in Turkish", () => {
    applyLanguage("tr");
    setToday("2026-11-18");
    const now = new Date("2026-11-18T15:00:00");
    expect(ago("2026-11-18T14:59:40", now)).toBe("Az önce");
    expect(ago("2026-11-18T14:55:00", now)).toBe("5 dk önce");
    expect(ago("2026-11-18T13:00:00", now)).toBe("2 sa önce");
    expect(ago("2026-11-17T09:00:00", now)).toBe("Dün");
    expect(ago("2026-11-15T09:00:00", now)).toBe("3 gün önce");
    expect(ago("2026-08-01T09:00:00", now)).toBe("1 Ağu 2026");
    expect(lateLabel("2026-11-06", "2026-11-18")).toBe("12 gün gecikti");
  });

  it("keeps English percentages and month names as they were", () => {
    expect(percent(69)).toBe("69%");
    expect(monthYear("2026-11")).toBe("November 2026");
  });
});

describe("money", () => {
  it.each(cases.display)("shows $cents cents as $text", ({ cents, text }) => {
    expect(money(cents)).toBe(text);
  });

  it("shows a unit price with its cents, not rounded", () => {
    expect(price(499)).toBe("$4.99");
    expect(price(125000)).toBe("$1,250.00");
    expect(price(0)).toBe("$0.00");
    expect(price(10_000_000_000_000)).toBe("$100,000,000,000.00");
  });

  it("rounds halves up, not to even", () => {
    expect(money(30150)).toBe("$302");
    expect(money(30149)).toBe("$301");
    expect(money(250)).toBe("$3");
    expect(money(350)).toBe("$4");
  });

  it("shortens axis labels", () => {
    expect(moneyShort(125_000_000)).toBe("$1.3M");
    expect(moneyShort(120_000_000)).toBe("$1.2M");
    expect(moneyShort(25_000_000)).toBe("$250k");
    expect(moneyShort(0)).toBe("$0");
    // A credit balance on a ledger's axis: the sign before the dollar, as money is written.
    expect(moneyShort(-300_000)).toBe("-$3k");
    expect(moneyShort(-120_000_000)).toBe("-$1.2M");
    expect(moneyShort(-4_200)).toBe("-$42");
  });

  it("turns typed dollars into exact cents and back", () => {
    expect(toCents("1,250.50")).toBe(125050);
    expect(toCents("$0.07")).toBe(7);
    expect(toCents("123.45")).toBe(12345);
    expect(toCents("1200")).toBe(120000);
    expect(centsToInput(125050)).toBe("1250.50");
    expect(centsToInput(120000)).toBe("1200");
  });
});

describe("dates", () => {
  it("formats table dates", () => {
    expect(dateLabel("2026-11-18")).toBe("18 Nov 2026");
    expect(dateLabel("2026-01-02T10:00:00")).toBe("2 Jan 2026");
  });

  it("says how late a deal is", () => {
    expect(lateLabel("2026-11-06", "2026-11-18")).toBe("12 days late");
    expect(lateLabel("2026-11-17", "2026-11-18")).toBe("1 day late");
  });

  it("says how long ago something happened", () => {
    setToday("2026-11-18");
    const now = new Date("2026-11-18T15:00:00");
    expect(ago("2026-11-15T09:00:00", now)).toBe("3 days ago");
    expect(ago("2026-11-17T09:00:00", now)).toBe("Yesterday");
    expect(ago("2026-11-18T13:00:00", now)).toBe("2 h ago");
    expect(ago("2026-11-18T14:50:00", now)).toBe("10 min ago");
    expect(ago("2026-08-01T09:00:00", now)).toBe("1 Aug 2026");
  });

  it("sorts follow-ups into overdue, today, upcoming and later", () => {
    expect(followUpState("2026-11-17", false, "2026-11-18")).toBe("overdue");
    expect(followUpState("2026-11-18", false, "2026-11-18")).toBe("today");
    expect(followUpState("2026-12-02", false, "2026-11-18")).toBe("upcoming");
    expect(followUpState("2026-12-03", false, "2026-11-18")).toBe("later");
    expect(followUpState("2026-11-01", true, "2026-11-18")).toBe("done");
  });
});

describe("fold", () => {
  it("matches I, İ, ı and i, and lowercases the rest", () => {
    expect(fold("İstanbul")).toBe("istanbul");
    expect(fold("Invoice")).toBe("invoice");
  });

  it.each(cases.fold)("folds $text to $folded, as the server does", ({ text, folded }) => {
    expect(fold(text)).toBe(folded);
  });

  it("ignores Turkish letter marks, so plain typing finds them", () => {
    expect(fold("Işık")).toBe(fold("ISIK"));
    expect(fold("IŞIK")).toBe("isik");
    expect(fold("Çelik")).toBe("celik");
    expect(fold("Öztürk Güneş")).toBe("ozturk gunes");
  });
});

describe("compareText", () => {
  it("sorts in each language's own alphabet", () => {
    // Turkish puts Ş after S; English treats Ş as S.
    expect(compareText("Sözen", "Şahin", "tr")).toBeLessThan(0);
    expect(compareText("Sözen", "Şahin", "en")).toBeGreaterThan(0);
    expect(compareText("Item 2", "Item 10", "en")).toBeLessThan(0);
  });
});

describe("Turkish formatters", () => {
  it("are built once, not on every call", () => {
    dateLabel("2026-11-18", "tr");
    percent(69, "tr");
    const dates = vi.spyOn(Intl, "DateTimeFormat");
    const numbers = vi.spyOn(Intl, "NumberFormat");
    try {
      for (let i = 0; i < 3; i++) {
        dateLabel("2026-11-18", "tr");
        percent(69, "tr");
      }
      expect(dates).not.toHaveBeenCalled();
      expect(numbers).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
});
