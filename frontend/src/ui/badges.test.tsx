import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithData } from "../crm/testing";
import { applyLanguage } from "../i18n";
import { StageBadge } from "./badges";

afterEach(() => applyLanguage("en"));

describe("StageBadge", () => {
  it("names the stage from its key, in the chosen language", () => {
    applyLanguage("tr");
    renderWithData(<StageBadge stage="won" />);
    expect(screen.getByText("Kazanıldı")).toBeInTheDocument();
  });
});
