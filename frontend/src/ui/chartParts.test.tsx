import { render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { moneyShort } from "../format";
import { axisTicks, ChartArea, moneyTicks } from "./chartParts";

const layers = (container: HTMLElement) =>
  [...container.querySelectorAll("g")].map((g) => g.getAttribute("tabindex"));

describe("ChartArea", () => {
  it("is hidden from screen readers", () => {
    const { container } = render(<ChartArea className="h-[10px]">x</ChartArea>);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.firstElementChild).toHaveClass("h-[10px]");
  });

  it("takes recharts' layers out of the Tab order, those drawn later too", async () => {
    const { container } = render(
      <ChartArea className="h-[10px]">
        <svg>
          <g className="recharts-zIndex-layer_300" />
        </svg>
      </ChartArea>,
    );
    expect(layers(container)).toEqual(["-1"]);
    // ResponsiveContainer draws the chart after it has measured, so layers come after mount.
    const later = document.createElementNS("http://www.w3.org/2000/svg", "g");
    later.setAttribute("class", "recharts-zIndex-layer_2000");
    container.querySelector("svg")!.append(later);
    await waitFor(() => expect(layers(container)).toEqual(["-1", "-1"]));
  });

  it("leaves a group that isn't a layer alone", () => {
    const { container } = render(
      <ChartArea className="h-[10px]">
        <svg>
          <g className="recharts-bar" />
        </svg>
      </ChartArea>,
    );
    expect(layers(container)).toEqual([null]);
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

describe("the ticks of a chart drawn with nothing in it", () => {
  const k = (dollars: number) => dollars * 100_000;

  it("are moneyTicks' over the values", () => {
    expect(axisTicks([k(12.35), 0])).toEqual([0, k(5), k(10), k(15)]);
  });

  it("hold $0 and the lowest value when every value is below zero, as a credit account's", () => {
    expect(axisTicks([k(-3), k(-12.35)])).toEqual([k(-15), k(-10), k(-5), 0]);
  });

  it("run from $0 to $100k when every value is zero", () => {
    expect(axisTicks([0, 0, 0])).toEqual([0, k(20), k(40), k(60), k(80), k(100)]);
  });
});
