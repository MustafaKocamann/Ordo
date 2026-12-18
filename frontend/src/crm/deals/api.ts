import { t } from "../../i18n";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { api, useRefreshAll } from "../../api";
import { addDays, centsToInput, daysBetween, toCents, today } from "../../format";

export type Stage = { key: string; name: string; probability: number; open: boolean };

/** The stages come from the backend, the single source. Loaded once; pages suspend until then. */
export function useStages(): Stage[] {
  return useSuspenseQuery({
    queryKey: ["stages"],
    queryFn: () => api.get<Stage[]>("/stages"),
    staleTime: Infinity,
  }).data;
}

export function useStageMap(): Record<string, Stage> {
  const stages = useStages();
  return Object.fromEntries(stages.map((s) => [s.key, s]));
}

/** A stage's name from its key, in the chosen language. */
export function useStageName(): (key: string) => string {
  const stages = useStageMap();
  return (key) => t(stages[key]?.name ?? key);
}

/** Value × probability ÷ 100 in whole cents, halves rounded up. Integer maths only. */
export function expectedCents(valueCents: number, probability: number): number {
  return Math.floor((valueCents * probability + 50) / 100);
}

export type Deal = {
  id: number;
  name: string;
  organization_id: number | null;
  organization_name: string | null;
  contact_id: number | null;
  contact_name: string | null;
  stage: string;
  value_cents: number;
  probability: number;
  close_date: string;
  position: number;
  is_late: boolean;
  expected_cents: number;
  /** The earliest follow-up on the deal not done yet. */
  next_follow_up: string | null;
  /** The day of the latest activity, or the day the deal was made. */
  last_activity_on: string;
  created_at: string;
  created_by_name: string | null;
};

/** An open deal with no activity for this many days is flagged as quiet. */
export const QUIET_AFTER_DAYS = 14;

/** Days since the last activity, once there have been enough to flag; otherwise null. */
export function quietDays(lastActivityOn: string, now = today()): number | null {
  const days = daysBetween(lastActivityOn, now);
  return days >= QUIET_AFTER_DAYS ? days : null;
}

/** A new deal for the same customer and amount: wholesale customers reorder. At the first stage, closing in 30 days. */
export function repeatOrder(d: Deal, stages: Stage[], now = today()): DealForm {
  const first = stages[0];
  return {
    name: d.name,
    organization_id: d.organization_id,
    contact_id: d.organization_id === null ? null : d.contact_id,
    stage: first.key,
    value: centsToInput(d.value_cents),
    probability: String(first.probability),
    close_date: addDays(now, 30),
  };
}

/** The largest deal value, as in the backend: value × probability stays an exact whole number. */
export const MAX_VALUE_CENTS = 10_000_000_000_000;

export const MONEY = /^\$?(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/;

export function isValidDate(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const dealSchema = z.object({
  name: z.string().trim().min(1, "Enter a name"),
  organization_id: z
    .number()
    .nullable()
    .refine((v): boolean => v !== null, "Choose an organization"),
  contact_id: z.number().nullable(),
  stage: z.string().min(1, "Choose a stage"),
  value: z
    .string()
    .trim()
    .min(1, "Enter a value")
    .refine((v) => v === "" || MONEY.test(v), "Enter an amount of $0 or more")
    .refine(
      (v) => !MONEY.test(v) || toCents(v) <= MAX_VALUE_CENTS,
      "Enter an amount up to $100 billion",
    ),
  probability: z
    .string()
    .trim()
    .min(1, "Enter a probability")
    .refine(
      (v) => v === "" || (/^\d+$/.test(v) && Number(v) <= 100),
      "Enter a whole number from 0 to 100",
    ),
  close_date: z.string().refine(isValidDate, "Choose a close date"),
});

export type DealForm = z.infer<typeof dealSchema>;

export function dealToForm(d: Deal): DealForm {
  return {
    name: d.name,
    organization_id: d.organization_id,
    contact_id: d.contact_id,
    stage: d.stage,
    value: centsToInput(d.value_cents),
    probability: String(d.probability),
    close_date: d.close_date,
  };
}

export function dealToApi(f: DealForm) {
  return {
    name: f.name,
    organization_id: f.organization_id,
    contact_id: f.contact_id,
    stage: f.stage,
    value_cents: toCents(f.value),
    probability: Number(f.probability),
    close_date: f.close_date,
  };
}

export const useDeals = () =>
  useQuery({ queryKey: ["deals"], queryFn: () => api.get<Deal[]>("/deals") });

export const useDeal = (id: number) =>
  useQuery({ queryKey: ["deals", id], queryFn: () => api.get<Deal>(`/deals/${id}`) });

export function useSaveDeal(id?: number) {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (form: DealForm) =>
      id
        ? api.put<Deal>(`/deals/${id}`, dealToApi(form))
        : api.post<Deal>("/deals", dealToApi(form)),
    onSuccess: refresh,
  });
}

export type MoveResult = { deal: Deal; columns: Record<string, number[]> };

export function moveDeal(id: number, stage: string, index: number) {
  return api.post<MoveResult>(`/deals/${id}/move`, { stage, index });
}

export type DealImpact = {
  activities: number;
  activities_on_contacts: number;
  activities_dashboard_only: number;
};

export function dealDeleteText(name: string, i: DealImpact) {
  const parts: string[] = [];
  const count = i.activities;
  if (count && !i.activities_dashboard_only)
    parts.push(t("{{count}} activities will be kept on their contacts.", { count }));
  else if (count && !i.activities_on_contacts)
    parts.push(
      t(
        "{{count}} activities will be kept, and will only show on the dashboard, labelled Deleted deal.",
        { count },
      ),
    );
  else if (count)
    parts.push(
      t(
        "{{count}} activities will be kept: {{kept}} stay on their contacts, and {{dashboard}} will only show on the dashboard, labelled Deleted deal.",
        {
          count,
          kept: i.activities_on_contacts,
          dashboard: i.activities_dashboard_only,
        },
      ),
    );
  parts.push(t("This can't be undone."));
  return { title: t("Delete {{name}}?", { name }), body: parts.join(" ") };
}
