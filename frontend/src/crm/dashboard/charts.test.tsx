import { act, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { applyLanguage } from "../../i18n";
import { setThemeChoice } from "../../theme";
import { COLORS, useColors } from "../../ui/tokens";
import type { FunnelStage, Month } from "./api";
import {
  Funnel,
  funnelBands,
  funnelCaption,
  RevenueChart,
  revenueTicks,
  StageBar,
  WonLostChart,
} from "./charts";

const NAMES = {
  new: "New",
  qualified: "Qualified",
  proposal: "Proposal",
  negotiation: "Negotiation",
  won: "Won",
};

const funnel: FunnelStage[] = [
  { stage: "new", count: 74, value_cents: 512_000_000, moved_on_percent: 78 },
  { stage: "qualified", count: 58, value_cents: 421_400_000, moved_on_percent: 79 },
  { stage: "proposal", count: 46, value_cents: 348_600_000, moved_on_percent: 80 },
  { stage: "negotiation", count: 37, value_cents: 290_200_000, moved_on_percent: 73 },
  { stage: "won", count: 27, value_cents: 50_000_000, moved_on_percent: null },
];

const months: Month[] = [
  {
    month: "2026-10",
    revenue_cents: 23_810_000,
    won: 4,
    lost: 1,
    expected_cents: 0,
    future: false,
  },
  {
    month: "2026-11",
    revenue_cents: 18_600_000,
    won: 2,
    lost: 1,
    expected_cents: 120_000,
    future: false,
  },
  { month: "2026-12", revenue_cents: 0, won: 0, lost: 0, expected_cents: 900_000, future: true },
];

describe("the revenue chart's money ticks", () => {
  const month = (revenue_cents: number, expected_cents = 0): Month => ({
    month: "2026-01",
    revenue_cents,
    won: 0,
    lost: 0,
    expected_cents,
    future: false,
  });

  it("run from $0 past the highest revenue won, $238.1k, in steps of $50k", () => {
    expect(revenueTicks(months)).toEqual([
      0, 5_000_000, 10_000_000, 15_000_000, 20_000_000, 25_000_000,
    ]);
  });

  it("stay round where the data's top is a half: $12,350 gave $10.5k and $12.4k", () => {
    expect(revenueTicks([month(1_235_000), month(0)])).toEqual([0, 500_000, 1_000_000, 1_500_000]);
  });

  it("reach expected revenue above revenue won", () => {
    expect(revenueTicks([month(100_000, 31_440_000)]).at(-1)).toBe(40_000_000);
  });

  it("run from $0 to $100k when every month is zero", () => {
    expect(revenueTicks([month(0), month(0)])).toEqual([
      0, 2_000_000, 4_000_000, 6_000_000, 8_000_000, 10_000_000,
    ]);
  });
});

describe("funnel geometry", () => {
  it("makes each band's top edge as wide as the value reached, relative to the first stage", () => {
    const bands = funnelBands(funnel, 300, 340);
    expect(bands[0].topWidth).toBe(300);
    expect(bands[1].topWidth).toBeCloseTo((300 * 421_400_000) / 512_000_000);
    expect(bands[2].topWidth).toBeCloseTo((300 * 348_600_000) / 512_000_000);
    // Each band tapers to the next stage's width.
    expect(bands[0].bottomWidth).toBeCloseTo(bands[1].topWidth);
  });

  it("never draws a band narrower than a fifth of the funnel, and closes the last band", () => {
    const bands = funnelBands(funnel, 300, 340);
    expect(bands[4].topWidth).toBe(60); // $500k is under a fifth of $5.12M
    expect(bands[3].bottomWidth).toBe(60);
    expect(bands[4].bottomWidth).toBeCloseTo(60 * 0.82);
  });

  it("stacks the bands with a gap and fills the height", () => {
    const bands = funnelBands(funnel, 300, 340, 8);
    expect(bands[1].top - (bands[0].top + bands[0].height)).toBeCloseTo(8);
    expect(bands[4].top + bands[4].height).toBeCloseTo(340);
  });

  it("captions each stage with its deals and the share that moved on, except Won", () => {
    expect(funnelCaption(funnel[0])).toBe("74 deals · 78% moved on");
    expect(funnelCaption(funnel[4])).toBe("27 deals");
    expect(funnelCaption({ stage: "won", count: 1, value_cents: 1, moved_on_percent: null })).toBe(
      "1 deal",
    );
  });

  it("draws a band and label for every stage", () => {
    render(<Funnel stages={funnel} names={NAMES} />);
    const svg = screen.getByTestId("funnel");
    expect(svg.querySelectorAll("polygon")).toHaveLength(5);
    expect(svg).toHaveTextContent("$5,120,000");
    expect(svg).toHaveTextContent("58 deals · 79% moved on");
  });
});

describe("text alternatives", () => {
  it("every chart is hidden from screen readers and has a summary and table instead", () => {
    const { container } = render(
      <>
        <RevenueChart months={months} />
        <WonLostChart months={months} />
        <Funnel stages={funnel} names={NAMES} />
        <StageBar
          stages={[{ stage: "new", count: 2, value_cents: 500_000, expected_cents: 50_000 }]}
          names={{ new: "New" }}
        />
      </>,
    );
    expect(container.querySelectorAll("table")).toHaveLength(4);
    expect(
      screen.getByText(
        /Revenue won by month from October 2026 to December 2026, highest in October 2026 at \$238,100/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Still to come")).toBeInTheDocument();
    expect(screen.getByText(/6 won and 2 lost/)).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Qualified" })).toBeInTheDocument();
    for (const el of container.querySelectorAll("svg, .h-\\[340px\\], .h-\\[320px\\]")) {
      expect(el.closest("[aria-hidden=true]")).not.toBeNull();
    }
  });

  it("says when no deals closed in the period", () => {
    const quiet = months.map((m) => ({ ...m, revenue_cents: 0, won: 0, lost: 0 }));
    render(<RevenueChart months={quiet} />);
    expect(screen.getAllByText(/No deals closed in this period/).length).toBeGreaterThan(0);
  });
});

describe("charts in Turkish", () => {
  afterEach(() => applyLanguage("en"));

  it("summarises revenue in Turkish, with no suffix after a placeholder", () => {
    applyLanguage("tr");
    render(<RevenueChart months={months} />);
    expect(
      screen.getByText(
        "Ekim 2026 – Aralık 2026 arası aylık kazanılan gelir. En yüksek ay Ekim 2026: $238.100.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Henüz gelmedi")).toBeInTheDocument();
  });

  it("captions funnel stages with Turkish counts and percentages", () => {
    applyLanguage("tr");
    expect(funnelCaption({ stage: "won", count: 1, value_cents: 0, moved_on_percent: null })).toBe(
      "1 fırsat",
    );
    expect(funnelCaption(funnel[1])).toBe("58 fırsat · %79 ilerledi");
    render(<Funnel stages={funnel} names={NAMES} />);
    expect(screen.getAllByRole("cell", { name: "%78" }).length).toBeGreaterThan(0);
  });
});

describe("charts and the mode", () => {
  afterEach(() => setThemeChoice("light"));

  it("take the current mode's colours, and change with it", () => {
    const { result } = renderHook(() => useColors());
    expect(result.current).toEqual(COLORS.light);
    act(() => setThemeChoice("dark"));
    expect(result.current).toEqual(COLORS.dark);
  });

  it("redraw the funnel's labels in the new mode, keeping the stage fills", () => {
    render(<Funnel stages={funnel} names={NAMES} />);
    const value = within(screen.getByTestId("funnel")).getByText("$5,120,000");
    const band = document.querySelector('[data-stage="proposal"] polygon')!;
    expect(value).toHaveStyle({ fill: COLORS.light.ink });
    const fill = band.getAttribute("fill");
    act(() => setThemeChoice("dark"));
    expect(value).toHaveStyle({ fill: COLORS.dark.ink });
    expect(band.getAttribute("fill")).toBe(fill);
  });
});
