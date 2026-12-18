// @vitest-environment node
// The real PDF library, in Node: the document is laid out and written without errors. The brand's
// font files are served by Vite in the app, so here the PDF's built-in Helvetica stands in.
import { describe, expect, it, vi } from "vitest";
import type { PdfData } from "../documents/api";
import { pdfBlob } from "./render";

vi.mock("./fonts", () => ({ FONT: "Helvetica" }));
// The tokens module reads the theme from the browser as it loads; the PDF needs only its colours.
vi.mock("../../ui/tokens", () => ({
  PRINT: {
    ink: "black",
    muted: "gray",
    rule: "silver",
    shade: "whitesmoke",
    seaGreen: "green",
    marigold: "orange",
    coral: "salmon",
  },
}));

const DATA: PdfData = {
  title: "Quote",
  number: "Q-0004",
  dates: [
    { label: "Date", value: "18 Nov 2026" },
    { label: "Valid until", value: "18 Dec 2026" },
  ],
  recipientLabel: "For",
  organization: "Alpha Supply",
  contact: "Ann Alpha",
  headings: {
    description: "Description",
    quantity: "Qty",
    unitPrice: "Unit price",
    amount: "Amount",
  },
  lines: [
    { description: "Steel shelving", quantity: "2", unitPrice: "$189.00", amount: "$378.00" },
  ],
  totalLabel: "Total",
  total: "$378.00",
  notesLabel: "Notes",
  notes: "Delivery included",
  footer: "All prices are in US dollars.",
};

describe("pdfBlob", () => {
  it("writes a PDF file", async () => {
    const blob = await pdfBlob(DATA);
    const head = new TextDecoder().decode((await blob.arrayBuffer()).slice(0, 5));
    expect(head).toBe("%PDF-");
    expect(blob.size).toBeGreaterThan(1000);
  });

  it("writes one without a number, contact or notes", async () => {
    const blob = await pdfBlob({
      ...DATA,
      number: null,
      contact: null,
      notes: null,
      organization: null,
    });
    expect(blob.size).toBeGreaterThan(1000);
  });
});
