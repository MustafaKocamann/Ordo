import { t } from "../../i18n";
import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { api, useRefreshAll } from "../../api";
import { compareText } from "../../format";

export type OrganizationRow = {
  id: number;
  name: string;
  website: string | null;
  industry: string | null;
  contact_count: number;
  open_deal_count: number;
  open_value_cents: number;
};

export type Organization = {
  id: number;
  name: string;
  website: string | null;
  industry: string | null;
  notes: string | null;
  created_at: string;
  created_by_name: string | null;
  contacts: { id: number; name: string; job_title: string | null; status: string }[];
  deals: {
    id: number;
    name: string;
    stage: string;
    value_cents: number;
    close_date: string;
    is_late: boolean;
  }[];
};

const WEBSITE =
  /^https?:\/\/([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9](:\d+)?([/?#]\S*)?$/i;

export function withScheme(v: string) {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`;
}

/** An optional web address, https:// added when it's left out; the company's profile uses it too. */
export const websiteField = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || WEBSITE.test(withScheme(v)),
    "Enter a valid web address, like example.com",
  );

export const organizationSchema = z.object({
  name: z.string().trim().min(1, "Enter a name"),
  website: websiteField,
  industry: z.string(),
  notes: z.string(),
});

export type OrganizationForm = z.infer<typeof organizationSchema>;

export const emptyOrganization: OrganizationForm = {
  name: "",
  website: "",
  industry: "",
  notes: "",
};

export function organizationToForm(o: Organization): OrganizationForm {
  return {
    name: o.name,
    website: o.website ?? "",
    industry: o.industry ?? "",
    notes: o.notes ?? "",
  };
}

export const useOrganizations = () =>
  useQuery({
    queryKey: ["organizations"],
    queryFn: () => api.get<OrganizationRow[]>("/organizations"),
  });

/** The server sorts these lists in SQLite's order, which puts Ç, Ö, Ş and İ after Z; the screen uses the language's alphabet. */
export function sortOrganization(o: Organization): Organization {
  return { ...o, contacts: [...o.contacts].sort((a, b) => compareText(a.name, b.name)) };
}

export function sortIndustries(list: string[]): string[] {
  return [...list].sort((a, b) => compareText(a, b));
}

export const useOrganization = (id: number) =>
  useQuery({
    queryKey: ["organizations", id],
    queryFn: () => api.get<Organization>(`/organizations/${id}`),
    select: sortOrganization,
  });

export const useIndustries = () =>
  useQuery({
    queryKey: ["industries"],
    queryFn: () => api.get<string[]>("/organizations/industries"),
    select: sortIndustries,
  });

export function useSaveOrganization(id?: number) {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (form: OrganizationForm) =>
      id
        ? api.put<Organization>(`/organizations/${id}`, form)
        : api.post<Organization>("/organizations", form),
    onSuccess: refresh,
  });
}

export type OrganizationImpact = { contacts: number; deals: number; documents?: number };

export function organizationDeleteText(name: string, i: OrganizationImpact) {
  // "2 contacts and 1 deal": counted noun phrases, so each count gets its own singular or plural.
  const contacts = i.contacts ? t("{{count}} contacts", { count: i.contacts }) : null;
  const deals = i.deals ? t("{{count}} deals", { count: i.deals }) : null;
  const things =
    contacts && deals ? t("{{contacts}} and {{deals}}", { contacts, deals }) : (contacts ?? deals);
  const kept = things
    ? t("Its {{things}} will be kept, without an organization.", { things }) + " "
    : "";
  const documents = i.documents
    ? t("Its quotes and invoices will be kept, without an organization.") + " "
    : "";
  return {
    title: t("Delete {{name}}?", { name }),
    body: kept + documents + t("This can't be undone."),
  };
}
