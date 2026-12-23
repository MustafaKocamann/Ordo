// The company of the person signed in: its profile and its members (docs/specs/companies.md).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api, ApiError, useRefreshAll } from "../api";
import { emailField, phoneField } from "../crm/contacts/api";
import { websiteField } from "../crm/organizations/api";

export type Company = {
  id: number;
  name: string;
  address: string | null;
  tax_office: string | null;
  tax_number: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
};

export type Member = {
  id: number;
  email: string;
  name: string | null;
  joined: boolean;
  is_you: boolean;
};

export const NAME_LIMIT = 100;
const email = z.email();

export const companySchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(NAME_LIMIT, "Use 100 characters or fewer"),
  address: z.string(),
  tax_office: z.string(),
  tax_number: z
    .string()
    .refine(
      (v) => v.trim() === "" || /^(\d{10}|\d{11})$/.test(v.replace(/\s/g, "")),
      "Enter 10 digits, or 11 for a sole trader",
    ),
  phone: phoneField,
  email: emailField,
  website: websiteField,
});
export type CompanyForm = z.infer<typeof companySchema>;

export const emptyCompany: CompanyForm = {
  name: "",
  address: "",
  tax_office: "",
  tax_number: "",
  phone: "",
  email: "",
  website: "",
};

export function companyToForm(c: Company): CompanyForm {
  return {
    name: c.name,
    address: c.address ?? "",
    tax_office: c.tax_office ?? "",
    tax_number: c.tax_number ?? "",
    phone: c.phone ?? "",
    email: c.email ?? "",
    website: c.website ?? "",
  };
}

export const memberSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter an email address")
    .refine((v) => v === "" || email.safeParse(v).success, "Enter a valid email address"),
});
export type MemberForm = z.infer<typeof memberSchema>;

export const COMPANY_KEY = ["company"] as const;

/** The person's company, or null when they belong to none. The sign-in gate asks for it. */
export const useCompany = () =>
  useQuery({
    queryKey: COMPANY_KEY,
    queryFn: async () => (await api.get<{ company: Company | null }>("/company")).company,
  });

export const useMembers = () =>
  useQuery({
    queryKey: ["company", "members"],
    queryFn: () => api.get<Member[]>("/company/members"),
  });

/** Sets up a company; the gate then opens the app with it. */
export function useSetUpCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (form: CompanyForm) => api.post<Company>("/company", form),
    onSuccess: (company) => qc.setQueryData(COMPANY_KEY, company),
    // A teammate added this person while the setup screen was open: their company opens.
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409)
        return qc.invalidateQueries({ queryKey: COMPANY_KEY });
    },
  });
}

export function useSaveCompany() {
  const refresh = useRefreshAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (form: CompanyForm) => api.put<Company>("/company", form),
    // The top bar shows the new name at once, before everything loads again.
    onSuccess: async (company) => {
      qc.setQueryData(COMPANY_KEY, company);
      await refresh();
    },
  });
}

export function useAddMember() {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (form: MemberForm) => api.post<Member>("/company/members", form),
    onSuccess: refresh,
  });
}

/** What a member's row and the remove question call them: their name, else their email. */
export function memberName(m: Member): string {
  return m.name ?? m.email;
}
