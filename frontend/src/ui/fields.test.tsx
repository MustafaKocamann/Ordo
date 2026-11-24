import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Combobox, Segmented } from "./fields";

const options = [
  { value: 1, label: "İstanbul Lojistik" },
  { value: 2, label: "Çelik Yapı" },
  { value: 3, label: "Corbel Packaging" },
];

async function typeIn(text: string) {
  const user = userEvent.setup({ delay: null });
  render(<Combobox id="org" options={options} value={null} onChange={vi.fn()} />);
  await user.type(screen.getByRole("combobox"), text);
  return screen.getAllByRole("option").map((o) => o.textContent);
}

describe("Combobox search", () => {
  it("finds İstanbul with a plain i", async () => {
    expect(await typeIn("istanbul")).toEqual(["İstanbul Lojistik"]);
  });

  it("finds Çelik without the letter mark", async () => {
    expect(await typeIn("celik")).toEqual(["Çelik Yapı"]);
  });
});

describe("Segmented", () => {
  it("marks an option written in another language with its lang", () => {
    render(
      <Segmented
        label="Language"
        options={[
          { value: "en", label: "English", lang: "en" },
          { value: "tr", label: "Türkçe", lang: "tr" },
        ]}
        value="en"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("radio", { name: "Türkçe" })).toHaveAttribute("lang", "tr");
  });
});
