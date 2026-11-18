import { describe, expect, it } from "vitest";
import cases from "../../shared/cases.json";
import { ago, centsToInput, dateLabel, followUpState, lateLabel, money, moneyShort, setToday, toCents } from "./format";

describe("money", () => {
  it.each(cases.display)("shows $cents cents as $text", ({ cents, text }) => {
    expect(money(cents)).toBe(text);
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
