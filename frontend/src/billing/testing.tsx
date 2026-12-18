// Test data for billing: quotes, invoices and bills as the backend sends them, for fakeServer().
import { vi } from "vitest";

const LINE = {
  product_id: 1,
  description: "Steel shelving",
  quantity: 2,
  unit_price_cents: 18900,
  amount_cents: 37800,
};

const document = (id: number, status: string, closing: Record<string, string>) => ({
  id,
  number: id,
  organization_id: 1,
  organization_name: "Alpha Supply",
  contact_id: 11,
  contact_name: "Ann Alpha",
  issue_date: "2026-11-01",
  status,
  total_cents: 37800,
  notes: null,
  created_at: "2026-11-01T10:00:00",
  updated_at: "2026-11-01T10:00:00",
  created_by_name: "Ayşe Demir",
  ...closing,
});

export const quote = (id: number, status: string) =>
  document(id, status, { expiry_date: "2026-12-01" });

export const QUOTES = [
  quote(1, "draft"),
  quote(2, "sent"),
  { ...quote(3, "expired"), organization_id: 2, organization_name: "Beta Foods" },
  quote(4, "accepted"),
  quote(5, "declined"),
];

export const quoteWithLines = (id: number, status: string, more: object = {}) => ({
  ...quote(id, status),
  lines: [LINE],
  invoice_id: null,
  invoice_number: null,
  ...more,
});

export const invoice = (id: number, status: string) =>
  document(id, status, { due_date: "2026-12-01", paid_on: status === "paid" ? "2026-11-10" : "" });

export const INVOICES = [
  invoice(1, "draft"),
  invoice(2, "sent"),
  invoice(3, "overdue"),
  invoice(4, "paid"),
];

export const invoiceWithLines = (id: number, status: string, more: object = {}) => ({
  ...invoice(id, status),
  lines: [LINE],
  quote_id: null,
  quote_number: null,
  ...more,
});

export const bill = (id: number, number: string, status: string, more: object = {}) => ({
  id,
  number,
  supplier: "Allied Steel Mills",
  category: "raw_materials",
  amount_cents: 125050,
  bill_date: "2026-11-01",
  due_date: "2026-12-01",
  paid_on: status === "paid" ? "2026-11-10" : null,
  notes: null,
  status,
  created_at: "2026-11-01T11:00:00",
  created_by_name: null,
  ...more,
});

export const BILLS = [
  bill(1, "ASM-1", "unpaid"),
  bill(2, "RL-2", "overdue", { supplier: "Riverbank Logistics", category: "shipping" }),
  bill(3, "CPP-3", "paid", { supplier: "Crown Property", category: "rent" }),
];

export const BILLING_REPLIES = {
  "GET /quotes": QUOTES,
  "GET /invoices": INVOICES,
  "GET /bills": BILLS,
};

/** The browser's object URLs, which jsdom doesn't have. */
export function stubObjectUrls() {
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:pdf-${++n}`);
  URL.revokeObjectURL = vi.fn();
}
