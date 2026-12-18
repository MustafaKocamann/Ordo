import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { api, useRefreshAll } from "../../api";
import { isValidDate, MAX_VALUE_CENTS, MONEY } from "../../crm/deals/api";
import { addDays, centsToInput, toCents, today } from "../../format";
import { t } from "../../i18n";

/** The categories, in their order (spec: Billing, Data model). The backend has the same keys. */
export const CATEGORIES = [
  "inventory",
  "raw_materials",
  "shipping",
  "utilities",
  "rent",
  "software",
  "equipment",
  "professional_services",
  "office_supplies",
  "other",
] as const;

const CATEGORY_LABEL: Record<string, string> = {
  inventory: "Inventory",
  raw_materials: "Raw materials",
  shipping: "Shipping",
  utilities: "Utilities",
  rent: "Rent",
  software: "Software",
  equipment: "Equipment",
  professional_services: "Professional services",
  office_supplies: "Office supplies",
  other: "Other",
};

export const categoryLabel = (key: string) => t(CATEGORY_LABEL[key] ?? key);

export type Bill = {
  id: number;
  number: string;
  supplier: string;
  category: string;
  amount_cents: number;
  bill_date: string;
  due_date: string;
  paid_on: string | null;
  notes: string | null;
  /** paid, unpaid or overdue, worked out by the backend from today. */
  status: string;
  created_at: string;
  created_by_name?: string | null;
};

/** The list's filter, kept in the address as ?show=. Unpaid holds overdue bills too. */
export type Show = "all" | "unpaid" | "overdue" | "paid";

export function readShow(value: string | null): Show {
  return value === "unpaid" || value === "overdue" || value === "paid" ? value : "all";
}

export function shows(b: Pick<Bill, "status">, show: Show): boolean {
  if (show === "all") return true;
  if (show === "unpaid") return b.status !== "paid";
  return b.status === show;
}

export const billSchema = z
  .object({
    number: z.string().trim().min(1, "Enter the bill number"),
    supplier: z.string().trim().min(1, "Enter the supplier"),
    category: z
      .string()
      .refine((v) => (CATEGORIES as readonly string[]).includes(v), "Choose a category"),
    // A deal value's money rules.
    amount: z
      .string()
      .trim()
      .min(1, "Enter an amount")
      .refine((v) => v === "" || MONEY.test(v), "Enter an amount of $0 or more")
      .refine(
        (v) => !MONEY.test(v) || toCents(v) <= MAX_VALUE_CENTS,
        "Enter an amount up to $100 billion",
      ),
    bill_date: z.string().refine(isValidDate, "Choose a date"),
    due_date: z.string().refine(isValidDate, "Choose a due date"),
    notes: z.string(),
  })
  .superRefine((v, ctx) => {
    if (isValidDate(v.bill_date) && isValidDate(v.due_date) && v.due_date < v.bill_date)
      ctx.addIssue({
        code: "custom",
        path: ["due_date"],
        message: "Choose a due date on or after the bill's date",
      });
  });

export type BillForm = z.infer<typeof billSchema>;

/** A new bill: dated today, due in 30 days. */
export function emptyBill(now = today()): BillForm {
  return {
    number: "",
    supplier: "",
    category: "",
    amount: "",
    bill_date: now,
    due_date: addDays(now, 30),
    notes: "",
  };
}

export function billToForm(b: Bill): BillForm {
  return {
    number: b.number,
    supplier: b.supplier,
    category: b.category,
    amount: centsToInput(b.amount_cents),
    bill_date: b.bill_date,
    due_date: b.due_date,
    notes: b.notes ?? "",
  };
}

export function billToApi(f: BillForm) {
  return {
    number: f.number,
    supplier: f.supplier,
    category: f.category,
    amount_cents: toCents(f.amount),
    bill_date: f.bill_date,
    due_date: f.due_date,
    notes: f.notes,
  };
}

export const useBills = () =>
  useQuery({ queryKey: ["bills"], queryFn: () => api.get<Bill[]>("/bills") });

export const useBill = (id: number) =>
  useQuery({ queryKey: ["bills", id], queryFn: () => api.get<Bill>(`/bills/${id}`) });

export function useSaveBill(id?: number) {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (form: BillForm) =>
      id
        ? api.put<Bill>(`/bills/${id}`, billToApi(form))
        : api.post<Bill>("/bills", billToApi(form)),
    onSuccess: refresh,
  });
}
