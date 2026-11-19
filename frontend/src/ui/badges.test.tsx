import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithData } from "../crm/testing";
import { applyLanguage } from "../i18n";
import { setToday } from "../format";
import { NextStep, QuietBadge, StageBadge } from "./badges";

afterEach(() => applyLanguage("en"));

describe("StageBadge", () => {
  it("names the stage from its key, in the chosen language", () => {
    applyLanguage("tr");
    renderWithData(<StageBadge stage="won" />);
    expect(screen.getByText("Kazanıldı")).toBeInTheDocument();
  });
});

describe("next step and quiet badges (salesperson ideas 1 and 2)", () => {
  it("shows the next follow-up, or says there's no next step", () => {
    setToday("2026-11-18");
    const { rerender } = render(<NextStep date="2026-11-20" />);
    expect(screen.getByText("Fri 20 Nov")).toBeInTheDocument();
    rerender(<NextStep date={null} />);
    expect(screen.getByText("No next step")).toBeInTheDocument();
  });

  it("reads in Turkish", () => {
    applyLanguage("tr");
    setToday("2026-11-18");
    render(
      <>
        <NextStep date={null} />
        <QuietBadge days={21} />
      </>,
    );
    expect(screen.getByText("Sonraki adım yok")).toBeInTheDocument();
    expect(screen.getByText("21 gündür sessiz")).toBeInTheDocument();
  });

  it("counts quiet days in English", () => {
    render(<QuietBadge days={14} />);
    expect(screen.getByText("14 days quiet")).toBeInTheDocument();
  });
});
