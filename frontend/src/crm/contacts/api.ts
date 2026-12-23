import { t } from "../../i18n";
import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { api, useRefreshAll } from "../../api";

export const STATUSES = ["lead", "qualified", "customer"] as const;
export type Status = (typeof STATUSES)[number];

export type ContactRow = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  status: Status;
  organization_id: number | null;
  organization_name: string | null;
};

export type Contact = ContactRow & {
  created_at: string;
  created_by_name: string | null;
  deals: {
    id: number;
    name: string;
    stage: string;
    value_cents: number;
    close_date: string;
    is_late: boolean;
  }[];
};

const PHONE = /^[0-9 +\-()]+$/;
const email = z.email();

/** An optional email address; the company's profile checks it the same way. */
export const emailField = z
  .string()
  .trim()
  .refine((v) => v === "" || email.safeParse(v).success, "Enter a valid email address");

/** An optional phone number: digits, spaces and + - ( ), with at least one digit. */
export const phoneField = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || (PHONE.test(v) && /\d/.test(v)),
    "Use only digits, spaces and + - ( )",
  );

export const contactSchema = z.object({
  name: z.string().trim().min(1, "Enter a name"),
  email: emailField,
  phone: phoneField,
  job_title: z.string(),
  organization_id: z.number().nullable(),
  status: z.enum(STATUSES, "Choose a status"),
});

export type ContactForm = z.infer<typeof contactSchema>;

export const emptyContact: ContactForm = {
  name: "",
  email: "",
  phone: "",
  job_title: "",
  organization_id: null,
  status: "lead",
};

export function contactToForm(c: ContactRow): ContactForm {
  return {
    name: c.name,
    email: c.email ?? "",
    phone: c.phone ?? "",
    job_title: c.job_title ?? "",
    organization_id: c.organization_id,
    status: c.status,
  };
}

export const useContacts = () =>
  useQuery({ queryKey: ["contacts"], queryFn: () => api.get<ContactRow[]>("/contacts") });

export const useContact = (id: number) =>
  useQuery({ queryKey: ["contacts", id], queryFn: () => api.get<Contact>(`/contacts/${id}`) });

export function useSaveContact(id?: number) {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (form: ContactForm) =>
      id ? api.put<Contact>(`/contacts/${id}`, form) : api.post<Contact>("/contacts", form),
    onSuccess: refresh,
  });
}

export type ContactImpact = {
  deals: number;
  /** Their quotes and invoices, kept without a contact. */
  documents?: number;
  activities: number;
  activities_on_deals: number;
  activities_dashboard_only: number;
};

export function contactDeleteText(name: string, i: ContactImpact) {
  const parts: string[] = [];
  if (i.deals)
    parts.push(t("{{count}} deals will be kept with no main contact.", { count: i.deals }));
  const count = i.activities;
  if (count && !i.activities_dashboard_only)
    parts.push(t("{{count}} activities will be kept on their deals.", { count }));
  else if (count && !i.activities_on_deals)
    parts.push(
      t(
        "{{count}} activities will be kept, and will only show on the dashboard, labelled Deleted contact.",
        { count },
      ),
    );
  else if (count)
    parts.push(
      t(
        "{{count}} activities will be kept: {{kept}} stay on their deals, and {{dashboard}} will only show on the dashboard, labelled Deleted contact.",
        {
          count,
          kept: i.activities_on_deals,
          dashboard: i.activities_dashboard_only,
        },
      ),
    );
  if (i.documents) parts.push(t("Their quotes and invoices will be kept, without a contact."));
  parts.push(t("This can't be undone."));
  return { title: t("Delete {{name}}?", { name }), body: parts.join(" ") };
}
