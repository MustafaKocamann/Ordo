import { CalendarCheck, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  ago,
  daysBetween,
  longDate,
  money,
  monthLabel,
  monthName,
  percent,
  shortDay,
} from "../../format";
import { t } from "../../i18n";
import { PageHeader } from "../../ui/AppLayout";
import { Segmented } from "../../ui/fields";
import { EmptyState, LoadError, Loading } from "../../ui/states";
import { activityText, addedBy, type Activity } from "../activities/api";
import { DoneBox, stageIcon } from "../activities/Timeline";
import { useStageMap, useStageName } from "../deals/api";
import { DealForm } from "../deals/DealForm";
import { PERIODS, useDashboard, type Dashboard, type Period } from "./api";
import { Funnel, RevenueChart, StageBar, WonLostChart } from "./charts";

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const period = (
    PERIODS.some((p) => p.value === params.get("period")) ? params.get("period") : "last_12_months"
  ) as Period;
  const dash = useDashboard(period);
  const stages = useStageMap();
  const names = Object.fromEntries(Object.values(stages).map((s) => [s.key, t(s.name)]));
  const [adding, setAdding] = useState(false);

  const setPeriod = (p: Period) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (p === "last_12_months") next.delete("period");
        else next.set("period", p);
        return next;
      },
      { replace: true },
    );

  const newDeal = (
    <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
      <Plus size={18} aria-hidden="true" />
      {t("New deal")}
    </button>
  );

  const header = (
    <PageHeader
      title={t("Dashboard")}
      sub={dash.data ? longDate(dash.data.today) : undefined}
      actions={
        <>
          <Segmented
            label={t("Period")}
            options={PERIODS.map((p) => ({ value: p.value, label: t(p.label) }))}
            value={period}
            onChange={setPeriod}
          />
          {newDeal}
        </>
      }
    />
  );

  if (dash.isPending)
    return (
      <>
        {header}
        <Loading />
      </>
    );
  // A reload that fails for a moment keeps what's on screen; only a first load that fails shows the error.
  if (dash.data === undefined)
    return (
      <>
        {header}
        <LoadError error={dash.error} />
      </>
    );

  const d = dash.data;
  const first = d.months[0].month;
  const last = d.months[d.months.length - 1];
  const current = d.months.find((m) => m.month === d.today.slice(0, 7));
  const range = t("{{from}} to {{to}}", {
    from: `${monthLabel(first)} ${first.slice(0, 4)}`,
    to: `${monthLabel(last.month)} ${last.month.slice(0, 4)}`,
  });
  const followUpCount =
    d.follow_ups.overdue.length + d.follow_ups.today.length + d.follow_ups.upcoming.length;
  const nothingClosed = d.deals_won === 0 && d.deals_lost === 0;

  return (
    <>
      {header}

      <section className="panel mb-4 !px-6 !pt-6 !pb-4" aria-labelledby="revenue-heading">
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <h2 id="revenue-heading" className="!text-sm !font-medium text-ink-muted">
              {t("Revenue won")}
            </h2>
            <p
              className="num mt-1 text-[44px] leading-[1.1] font-semibold tracking-[-0.04em]"
              data-testid="revenue-won"
            >
              {money(d.revenue_won_cents)}
            </p>
            <p className="mt-1 text-[13px] text-ink-muted">
              {t("{{count}} deals won, {{range}}.", { count: d.deals_won, range })}
              {current &&
                !current.future &&
                ` ${t("{{month}} is month to date.", { month: monthName(current.month) })}`}
            </p>
          </div>
          <div className="flex gap-4 text-xs text-ink-muted" aria-hidden="true">
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full bg-sea-green" />
              {t("Revenue won")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-0.5 w-3 border-t-2 border-dashed border-marigold" />
              {t("Expected, by close month")}
            </span>
          </div>
        </div>
        <RevenueChart months={d.months} />
        {nothingClosed && d.open.count === 0 && (
          <div className="mt-2 flex justify-center">{newDeal}</div>
        )}
      </section>

      <KeyFigures d={d} names={names} nothingClosed={nothingClosed} />

      {/* Side by side when the row has room, one above the other beside the Copilot panel. */}
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
          <section className="panel" aria-labelledby="funnel-heading">
            <div className="mb-3">
              <h2 id="funnel-heading">{t("Sales funnel")}</h2>
              <p className="text-[13px] text-ink-muted">
                {t("Deals created in this period, and how many moved on")}
              </p>
            </div>
            <Funnel stages={d.funnel} names={names} />
          </section>

          <section className="panel" aria-labelledby="wonlost-heading">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="wonlost-heading">{t("Deals won and lost")}</h2>
              <div className="flex gap-3 text-xs text-ink-muted" aria-hidden="true">
                <span className="inline-flex items-center gap-1.5">
                  <i className="h-2 w-2 rounded-full bg-sea-green" />
                  {t("Won")}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <i className="h-2 w-2 rounded-full bg-raspberry" />
                  {t("Lost")}
                </span>
              </div>
            </div>
            <WonLostChart months={d.months} />
          </section>

          <section className="panel" aria-labelledby="followups-heading">
            <div className="mb-2 flex items-baseline justify-between">
              <h2 id="followups-heading">{t("Follow-ups")}</h2>
              <span className="text-[13px] text-ink-muted">
                {t("{{count}} open in the next 14 days", { count: followUpCount })}
              </span>
            </div>
            {followUpCount === 0 ? (
              <EmptyState
                compact
                icon={CalendarCheck}
                message={t("No follow-ups due. You're up to date.")}
              />
            ) : (
              <div className="flex flex-col gap-1">
                <FollowUpGroup
                  title={t("Overdue")}
                  items={d.follow_ups.overdue}
                  today={d.today}
                  alert
                />
                <FollowUpGroup title={t("Due today")} items={d.follow_ups.today} today={d.today} />
                <FollowUpGroup
                  title={t("Upcoming")}
                  items={d.follow_ups.upcoming}
                  today={d.today}
                />
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="recent-heading">
            <h2 id="recent-heading" className="mb-2">
              {t("Recent activity")}
            </h2>
            {d.recent.length === 0 ? (
              <EmptyState compact icon={CalendarCheck} message={t("Nothing logged yet.")} />
            ) : (
              <ol>
                {d.recent.map((a) => (
                  <RecentItem key={a.id} activity={a} />
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      <DealForm open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

/** Win rate, open pipeline, expected revenue and overdue follow-ups. */
function KeyFigures({
  d,
  names,
  nothingClosed,
}: {
  d: Dashboard;
  names: Record<string, string>;
  nothingClosed: boolean;
}) {
  return (
    // Four across when the row has room, two when it's narrow, as beside the Copilot panel.
    <section className="@container mb-4" aria-label={t("Key figures")}>
      <div className="grid grid-cols-2 gap-4 @4xl:grid-cols-4">
        <Figure
          label={t("Win rate")}
          value={d.win_rate_percent === null ? "–" : percent(d.win_rate_percent)}
          testId="win-rate"
        >
          <span>
            {nothingClosed
              ? t("No deals closed in this period")
              : t("{{won}} won, {{lost}} lost", { won: d.deals_won, lost: d.deals_lost })}
          </span>
          {!nothingClosed && (
            <div className="mt-1 flex h-2 gap-0.5 overflow-hidden rounded" aria-hidden="true">
              <span
                className="block h-full bg-sea-green"
                style={{ width: `${d.win_rate_percent}%` }}
              />
              <span className="block h-full flex-1 bg-raspberry" />
            </div>
          )}
        </Figure>
        <Figure label={t("Open pipeline")} value={money(d.open.value_cents)} testId="open-pipeline">
          <span>
            {d.open.late_count > 0
              ? t("{{count}} open deals, {{late}} running late", {
                  count: d.open.count,
                  late: d.open.late_count,
                })
              : t("{{count}} open deals", { count: d.open.count })}
          </span>
          <StageBar stages={d.open.by_stage} names={names} />
        </Figure>
        <Figure
          label={t("Expected revenue")}
          value={money(d.open.expected_cents)}
          testId="expected-revenue"
        >
          <span>{t("Open deals, value × probability")}</span>
        </Figure>
        <Figure
          label={t("Overdue follow-ups")}
          value={String(d.overdue_count)}
          alert={d.overdue_count > 0}
          testId="overdue-count"
        >
          <span>
            {d.follow_ups.today.length
              ? t("{{count}} more due today", { count: d.follow_ups.today.length })
              : t("None due today")}
          </span>
        </Figure>
      </div>
    </section>
  );
}

function Figure({
  label,
  value,
  alert,
  testId,
  children,
}: {
  label: string;
  value: string;
  alert?: boolean;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <div className="panel flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink-muted">{label}</span>
      <span
        className={`num text-[28px] leading-[1.1] font-semibold tracking-[-0.03em] ${alert ? "text-raspberry-strong" : ""}`}
        data-testid={testId}
      >
        {value}
      </span>
      <div className="flex flex-col gap-1 text-[12.5px] text-ink-muted">{children}</div>
    </div>
  );
}

/** Where an activity belongs: its contact and deal, or the "Deleted…" label. */
function linkedTo(a: Activity) {
  const parts: React.ReactNode[] = [];
  if (a.contact_id) {
    parts.push(
      <Link key="c" className="hover:underline" to={`/contacts/${a.contact_id}`}>
        {a.contact_name}
      </Link>,
    );
  }
  if (a.deal_id) {
    parts.push(
      <Link key="d" className="hover:underline" to={`/deals/${a.deal_id}`}>
        {a.organization_name ? `${a.organization_name}: ` : ""}
        {a.deal_name}
      </Link>,
    );
  } else if (a.organization_name) {
    parts.push(<span key="o">{a.organization_name}</span>);
  }
  if (!a.contact_id && !a.deal_id) {
    parts.push(
      <i key="x" className="italic">
        {a.deal_deleted ? t("Deleted deal") : t("Deleted contact")}
      </i>,
    );
  }
  return parts.flatMap((p, i) => (i ? [<span key={`s${i}`}> · </span>, p] : [p]));
}

function FollowUpGroup({
  title,
  items,
  today,
  alert,
}: {
  title: string;
  items: Activity[];
  today: string;
  alert?: boolean;
}) {
  const stageName = useStageName();
  if (!items.length) return null;
  return (
    <div>
      <h3 className="mt-2 mb-1 flex items-center gap-2 text-xs font-semibold tracking-[0.06em] text-ink-muted uppercase">
        {title}
        <span
          className={`num rounded-full px-1.5 tracking-normal ${alert ? "bg-raspberry-tint text-raspberry-strong" : "bg-mist-tint text-ink"}`}
        >
          {items.length}
        </span>
      </h3>
      <ul>
        {items.map((a) => {
          const late = daysBetween(a.follow_up_date!, today);
          const chip =
            late > 0 ? (
              <span className="chip bg-raspberry-tint text-raspberry-strong">
                {t("{{count}} days", { count: late })}
              </span>
            ) : late === 0 ? (
              <span className="chip bg-marigold-tint text-marigold-text">{t("Today")}</span>
            ) : (
              <span className="chip bg-cerulean-tint text-cerulean-strong">
                {shortDay(a.follow_up_date!)}
              </span>
            );
          return (
            <li
              key={a.id}
              className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-start gap-2.5 py-2"
              data-testid="follow-up"
            >
              <span className="pt-0.5">
                <DoneBox activity={a} />
              </span>
              <div className="min-w-0">
                <p className="font-medium">{activityText(a, stageName)}</p>
                <p className="text-[12.5px] text-ink-muted">{linkedTo(a)}</p>
              </div>
              {chip}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RecentItem({ activity: a }: { activity: Activity }) {
  const stageName = useStageName();
  const { Icon, tone } = stageIcon(a);
  return (
    <li
      className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-start gap-3 py-2"
      data-testid="recent-item"
    >
      <span className={`grid h-8 w-8 place-items-center rounded-[10px] ${tone}`} aria-hidden="true">
        <Icon size={16} />
      </span>
      <div className="min-w-0">
        <p className="font-medium">{activityText(a, stageName)}</p>
        <p className="text-[12.5px] text-ink-muted">
          {linkedTo(a)}
          {a.kind === "stage_change" && a.deal_value_cents !== null && (
            <>
              {" · "}
              <span className="num font-semibold text-ink">{money(a.deal_value_cents)}</span>
            </>
          )}
        </p>
      </div>
      <div className="text-right text-xs text-ink-muted">
        <time className="whitespace-nowrap" dateTime={a.happened_at}>
          {ago(a.happened_at)}
        </time>
        <p className="mt-0.5 max-w-40 truncate">{addedBy(a)}</p>
      </div>
    </li>
  );
}
