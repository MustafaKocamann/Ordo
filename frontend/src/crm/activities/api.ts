import { t } from "../../i18n";
import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { api, useRefreshAll } from "../../api";
import { nowInput } from "../../format";
import { isValidDate } from "../deals/api";

export const KINDS = ["note", "call", "email"] as const;
export const KIND_LABEL: Record<string, string> = {
  note: "Note",
  call: "Call",
  email: "Email",
  stage_change: "Stage change",
};

export type Activity = {
  id: number;
  kind: "note" | "call" | "email" | "stage_change";
  description: string;
  happened_at: string;
  contact_id: number | null;
  contact_name: string | null;
  deal_id: number | null;
  deal_name: string | null;
  deal_value_cents: number | null;
  organization_name: string | null;
  contact_deleted: boolean;
  deal_deleted: boolean;
  from_stage: string | null;
  to_stage: string | null;
  follow_up_date: string | null;
  follow_up_done: boolean;
  created_at: string;
  created_by_name: string | null;
};

/** Who added an activity: their name, or "Sample data" for the sample data's. */
export const addedBy = (a: Activity) => a.created_by_name ?? t("Sample data");

export const NOT_FUTURE =
  "This can't be in the future. Use a follow-up date for things still to do";

export const activitySchema = z
  .object({
    kind: z.enum(KINDS, "Choose a type"),
    description: z.string().trim().min(1, "Enter a description"),
    happened_at: z
      .string()
      .min(1, "Enter when it happened")
      .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v), "Enter when it happened")
      .refine((v) => v === "" || v.slice(0, 16) <= nowInput(), NOT_FUTURE),
    contact_id: z.number().nullable(),
    deal_id: z.number().nullable(),
    follow_up_date: z.string().refine((v) => v === "" || isValidDate(v), "Choose a valid date"),
    follow_up_done: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.contact_id === null && v.deal_id === null)
      ctx.addIssue({
        code: "custom",
        path: ["deal_id"],
        message: "Link this to a contact or a deal",
      });
    if (v.follow_up_done && !v.follow_up_date)
      ctx.addIssue({
        code: "custom",
        path: ["follow_up_done"],
        message: "Add a follow-up date first",
      });
  });

export type ActivityForm = z.infer<typeof activitySchema>;

/** What an activity says. A stage change is stored in English, so it's worded from its two stages. */
export function activityText(a: Activity, stageName: (key: string) => string): string {
  if (a.kind === "stage_change" && a.from_stage && a.to_stage)
    return t("Moved from {{from}} to {{to}}", {
      from: stageName(a.from_stage),
      to: stageName(a.to_stage),
    });
  return a.description;
}

export function activityToForm(a: Activity): ActivityForm {
  return {
    kind: a.kind === "stage_change" ? "note" : a.kind,
    description: a.description,
    happened_at: a.happened_at.slice(0, 16),
    contact_id: a.contact_id,
    deal_id: a.deal_id,
    follow_up_date: a.follow_up_date ?? "",
    follow_up_done: a.follow_up_done,
  };
}

export function activityToApi(f: ActivityForm) {
  return {
    ...f,
    follow_up_date: f.follow_up_date || null,
    follow_up_done: f.follow_up_date ? f.follow_up_done : false,
  };
}

export function useTimeline(filter: { contactId?: number; dealId?: number }) {
  const q = filter.contactId ? `contact_id=${filter.contactId}` : `deal_id=${filter.dealId}`;
  return useQuery({
    queryKey: ["activities", filter],
    queryFn: () => api.get<Activity[]>(`/activities?${q}`),
  });
}

export function useSaveActivity(id?: number) {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (form: ActivityForm) =>
      id
        ? api.put<Activity>(`/activities/${id}`, activityToApi(form))
        : api.post<Activity>("/activities", activityToApi(form)),
    onSuccess: refresh,
  });
}

export function useFollowUpDone() {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: ({ id, done }: { id: number; done: boolean }) =>
      api.patch<Activity>(`/activities/${id}/follow-up`, { done }),
    onSuccess: refresh,
  });
}
