import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";
import type { Activity } from "../activities/api";

export const PERIODS = [
  { value: "last_12_months", label: "Last 12 months" },
  { value: "last_6_months", label: "Last 6 months" },
  { value: "calendar_year", label: "This year" },
] as const;
export type Period = (typeof PERIODS)[number]["value"];

export type Month = {
  month: string;
  revenue_cents: number;
  won: number;
  lost: number;
  expected_cents: number;
  future: boolean;
};
export type FunnelStage = {
  stage: string;
  count: number;
  value_cents: number;
  moved_on_percent: number | null;
};
export type StageTotal = {
  stage: string;
  count: number;
  value_cents: number;
  expected_cents: number;
};

export type Dashboard = {
  period: Period;
  today: string;
  months: Month[];
  revenue_won_cents: number;
  deals_won: number;
  deals_lost: number;
  win_rate_percent: number | null;
  open: {
    count: number;
    value_cents: number;
    expected_cents: number;
    late_count: number;
    by_stage: StageTotal[];
  };
  funnel: FunnelStage[];
  follow_ups: { overdue: Activity[]; today: Activity[]; upcoming: Activity[] };
  overdue_count: number;
  recent: Activity[];
};

export const useDashboard = (period: Period) =>
  useQuery({
    queryKey: ["dashboard", period],
    queryFn: () => api.get<Dashboard>(`/dashboard?period=${period}`),
    placeholderData: (prev) => prev,
  });
