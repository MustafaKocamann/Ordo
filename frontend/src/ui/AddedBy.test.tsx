import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { applyLanguage } from "../i18n";
import { AddedBy } from "./AddedBy";

afterEach(() => applyLanguage("en"));

describe("AddedBy", () => {
  it("names the person and the day", () => {
    render(<AddedBy name="Ayşe Demir" at="2026-11-18T10:30:00" />);
    expect(screen.getByText("Added by Ayşe Demir on 18 Nov 2026")).toBeInTheDocument();
  });

  it("shows an email as it is, when that is all there is", () => {
    render(<AddedBy name="sam@ordo.local" at="2026-11-02T08:00:00" />);
    expect(screen.getByText("Added by sam@ordo.local on 2 Nov 2026")).toBeInTheDocument();
  });

  it("says the sample data added it when there is no author", () => {
    render(<AddedBy name={null} at="2026-11-18T10:30:00" />);
    expect(screen.getByText("Added with the sample data on 18 Nov 2026")).toBeInTheDocument();
    expect(screen.queryByText(/Added by/)).toBeNull();
  });

  it("reads in Turkish", () => {
    applyLanguage("tr");
    render(<AddedBy name="Ayşe Demir" at="2026-11-18T10:30:00" />);
    expect(screen.getByText("Ekleyen: Ayşe Demir, 18 Kas 2026")).toBeInTheDocument();
  });

  it("reads the sample data line in Turkish", () => {
    applyLanguage("tr");
    render(<AddedBy name={null} at="2026-11-18T10:30:00" />);
    expect(screen.getByText("Örnek verilerle eklendi, 18 Kas 2026")).toBeInTheDocument();
  });
});
