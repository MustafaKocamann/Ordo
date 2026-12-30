// @vitest-environment node
// The PDF's font: a line falls back to the Latin Extended files for Turkish letters (ğ, ş, İ),
// which the Latin files don't hold, so without them a Turkish quote prints boxes.
import { describe, expect, it, vi } from "vitest";

const { register } = vi.hoisted(() => ({ register: vi.fn() }));
vi.mock("@react-pdf/renderer", () => ({
  Font: { register, registerHyphenationCallback: vi.fn() },
}));

describe("the PDF's font", () => {
  it("falls back to Latin Extended for ğ, ş and İ, in every weight", async () => {
    const { FONT } = await import("./fonts");
    expect(FONT).toEqual(["Instrument Sans", "Instrument Sans Ext"]);
    const families = Object.fromEntries(
      register.mock.calls.map(([family]) => [
        family.family,
        family.fonts.map((f: { src: string; fontWeight: number }) => [f.fontWeight, f.src]),
      ]),
    );
    for (const [name, files] of [
      ["Instrument Sans", "latin-"],
      ["Instrument Sans Ext", "latin-ext-"],
    ] as const) {
      expect(families[name].map(([weight]: [number]) => weight)).toEqual([400, 600, 700]);
      for (const [weight, src] of families[name])
        expect(src).toContain(`instrument-sans-${files}${weight}-normal.woff`);
    }
  });
});
