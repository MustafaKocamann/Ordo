// What quotes and invoices share: their lines, the form, its rules, and what the PDF shows.
import { z } from "zod";
import { isValidDate, MAX_VALUE_CENTS, MONEY } from "../../crm/deals/api";
import { addDays, centsToInput, dateLabel, price, toCents, today } from "../../format";
import { t } from "../../i18n";

export type Line = {
  product_id: number | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
  amount_cents: number;
};

/** A quote or an invoice as the API sends it, with closing_date in place of its own field. */
export type SalesDocument = {
  id: number;
  number: number;
  organization_id: number | null;
  organization_name: string | null;
  contact_id: number | null;
  contact_name: string | null;
  issue_date: string;
  closing_date: string;
  status: string;
  total_cents: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
};

export type SalesDocumentWithLines = SalesDocument & {
  lines: Line[];
  /** A quote: the invoice made from it. */
  invoice_id?: number | null;
  invoice_number?: number | null;
  /** An invoice: the quote it was made from. */
  quote_id?: number | null;
  quote_number?: number | null;
};

/** "Q-0004", "INV-0012". */
export function numberLabel(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(4, "0")}`;
}

export const MAX_QUANTITY = 1_000_000;
const QUANTITY = "Enter a whole number from 1 to 1,000,000";

export const lineSchema = z.object({
  product_id: z.number().nullable(),
  description: z.string().trim().min(1, "Enter a description"),
  quantity: z
    .string()
    .trim()
    .refine((v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= MAX_QUANTITY, QUANTITY),
  // A deal value's money rules.
  unit_price: z
    .string()
    .trim()
    .min(1, "Enter a unit price")
    .refine((v) => v === "" || MONEY.test(v), "Enter an amount of $0 or more")
    .refine(
      (v) => !MONEY.test(v) || toCents(v) <= MAX_VALUE_CENTS,
      "Enter an amount up to $100 billion",
    ),
});

export type LineForm = z.infer<typeof lineSchema>;

/** A line's amount in cents, or null while its quantity or price isn't valid yet. */
export function lineAmount(line: LineForm): number | null {
  const q = line.quantity.trim();
  const p = line.unit_price.trim();
  if (!/^\d+$/.test(q) || !MONEY.test(p)) return null;
  return Number(q) * toCents(p);
}

export function linesTotal(lines: LineForm[]): number {
  return lines.reduce((sum, line) => sum + (lineAmount(line) ?? 0), 0);
}

/** The form for both kinds. `closing` holds the messages for valid-until or the due date. */
export function documentSchema(closing: { missing: string; before: string }) {
  return z
    .object({
      organization_id: z
        .number()
        .nullable()
        .refine((v): boolean => v !== null, "Choose an organization"),
      contact_id: z.number().nullable(),
      issue_date: z.string().refine(isValidDate, "Choose a date"),
      closing_date: z.string().refine(isValidDate, closing.missing),
      notes: z.string(),
      lines: z.array(lineSchema).min(1, "Add at least one line"),
    })
    .superRefine((v, ctx) => {
      if (isValidDate(v.issue_date) && isValidDate(v.closing_date) && v.closing_date < v.issue_date)
        ctx.addIssue({ code: "custom", path: ["closing_date"], message: closing.before });
      if (linesTotal(v.lines) > MAX_VALUE_CENTS)
        ctx.addIssue({
          code: "custom",
          path: ["lines"],
          message: "The total can be at most $100 billion",
        });
    });
}

export type DocumentForm = z.infer<ReturnType<typeof documentSchema>>;

export const emptyLine = (): LineForm => ({
  product_id: null,
  description: "",
  quantity: "1",
  unit_price: "",
});

/** A new document: dated today, closing in 30 days, with one empty line. */
export function emptyDocument(now = today()): DocumentForm {
  return {
    organization_id: null,
    contact_id: null,
    issue_date: now,
    closing_date: addDays(now, 30),
    notes: "",
    lines: [emptyLine()],
  };
}

export function documentToForm(d: SalesDocumentWithLines): DocumentForm {
  return {
    organization_id: d.organization_id,
    contact_id: d.contact_id,
    issue_date: d.issue_date,
    closing_date: d.closing_date,
    notes: d.notes ?? "",
    lines: d.lines.map((l) => ({
      product_id: l.product_id,
      description: l.description,
      quantity: String(l.quantity),
      unit_price: centsToInput(l.unit_price_cents),
    })),
  };
}

/** The body to save; `closingField` is expiry_date for a quote, due_date for an invoice. */
export function documentToApi(f: DocumentForm, closingField: string) {
  return {
    organization_id: f.organization_id,
    contact_id: f.contact_id,
    issue_date: f.issue_date,
    [closingField]: f.closing_date,
    notes: f.notes,
    lines: f.lines.map((l) => ({
      product_id: l.product_id,
      description: l.description,
      quantity: Number(l.quantity),
      unit_price_cents: toCents(l.unit_price),
    })),
  };
}

/** What the PDF shows, already worded and formatted in the chosen language. */
export type PdfData = {
  title: string;
  number: string | null;
  dates: { label: string; value: string }[];
  recipientLabel: string;
  organization: string | null;
  contact: string | null;
  headings: { description: string; quantity: string; unitPrice: string; amount: string };
  lines: { description: string; quantity: string; unitPrice: string; amount: string }[];
  totalLabel: string;
  total: string;
  notesLabel: string;
  notes: string | null;
  footer: string;
};

export function pdfData(
  values: DocumentForm,
  words: { title: string; closingLabel: string; recipientLabel: string },
  names: { number: string | null; organization: string | null; contact: string | null },
): PdfData {
  const shown = (iso: string) => (isValidDate(iso) ? dateLabel(iso) : "–");
  return {
    title: words.title,
    number: names.number,
    dates: [
      { label: t("Date"), value: shown(values.issue_date) },
      { label: words.closingLabel, value: shown(values.closing_date) },
    ],
    recipientLabel: words.recipientLabel,
    organization: names.organization,
    contact: names.contact,
    headings: {
      description: t("Description"),
      quantity: t("Qty"),
      unitPrice: t("Unit price"),
      amount: t("Amount"),
    },
    lines: values.lines.map((line) => {
      const amount = lineAmount(line);
      return {
        description: line.description.trim(),
        // As it's saved: "007" is 7. Anything not a whole number shows as typed, to be fixed.
        quantity: /^\d+$/.test(line.quantity.trim())
          ? String(Number(line.quantity))
          : line.quantity.trim(),
        unitPrice: MONEY.test(line.unit_price.trim()) ? price(toCents(line.unit_price)) : "",
        amount: amount === null ? "" : price(amount),
      };
    }),
    totalLabel: t("Total"),
    total: price(linesTotal(values.lines)),
    notesLabel: t("Notes"),
    notes: values.notes.trim() || null,
    footer: t("All prices are in US dollars."),
  };
}
