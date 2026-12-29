import { render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChartArea } from "./chartParts";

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
