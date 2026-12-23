"""The dashboard: every figure for a period, computed here so the screen only draws."""

from datetime import date, timedelta
from typing import Literal, TypedDict

from fastapi import APIRouter
from sqlalchemy import select

from ordo import db, settings
from ordo.companies import CompanyId
from ordo.crm.activities import activity_out, activity_select
from ordo.crm.deals import OPEN_STAGES, STAGE_KEYS, expected_cents
from ordo.crm.tables import activities, deals

router = APIRouter()

Period = Literal["last_12_months", "last_6_months", "calendar_year"]
FUNNEL_STAGES = [*OPEN_STAGES, "won"]  # the funnel runs from New to Won


def _month(d: date, back: int) -> date:
    y, m = d.year, d.month - back
    while m <= 0:
        m += 12
        y -= 1
    return date(y, m, 1)


def period_months(period: str, today: date) -> list[str]:
    """The months shown, as YYYY-MM, oldest first."""
    if period == "calendar_year":
        return [f"{today.year}-{m:02d}" for m in range(1, 13)]
    n = 6 if period == "last_6_months" else 12
    return [_month(today, back).strftime("%Y-%m") for back in range(n - 1, -1, -1)]


def half_up_percent(part: int, whole: int) -> int | None:
    """part ÷ whole as a whole percent, halves rounded up, with integers only."""
    if whole == 0:
        return None
    return (200 * part + whole) // (2 * whole)


def funnel(
    deal_rows: list[dict], history: dict[int, list[tuple[str | None, str | None]]]
) -> list[dict]:
    """How many deals, and how much value, reached each stage.

    A deal reached every stage up to the furthest one in its history (or its current stage).
    A deal created at a later stage counts as having reached the earlier ones. Lost deals count
    up to the furthest open stage they reached.
    """
    order = {s: i for i, s in enumerate(FUNNEL_STAGES)}
    counts = [0] * len(FUNNEL_STAGES)
    values = [0] * len(FUNNEL_STAGES)
    for d in deal_rows:
        seen = {d["stage"]}
        for a, b in history.get(d["id"], []):
            seen.update(s for s in (a, b) if s)
        furthest = max((order[s] for s in seen if s in order), default=0)
        for i in range(furthest + 1):
            counts[i] += 1
            values[i] += d["value_cents"]
    return [
        {
            "stage": stage,
            "count": counts[i],
            "value_cents": values[i],
            "moved_on_percent": half_up_percent(counts[i + 1], counts[i])
            if i + 1 < len(FUNNEL_STAGES)
            else None,
        }
        for i, stage in enumerate(FUNNEL_STAGES)
    ]


class MonthTotals(TypedDict):
    month: str
    revenue_cents: int
    won: int
    lost: int
    expected_cents: int
    future: bool


class StageTotals(TypedDict):
    stage: str
    count: int
    value_cents: int
    expected_cents: int


@router.get("/dashboard")
def dashboard(company_id: CompanyId, period: Period = "last_12_months"):
    today = settings.today()
    t = today.isoformat()
    months = period_months(period, today)
    start = f"{months[0]}-01"
    soon = (today + timedelta(days=14)).isoformat()

    # One moment for every read, so the totals and the recent activity agree.
    with db.read() as conn:
        own_deals = select(deals).where(deals.c.company_id == company_id)
        all_deals = [dict(r._mapping) for r in conn.execute(own_deals)]
        changes = conn.execute(
            select(activities.c.deal_id, activities.c.from_stage, activities.c.to_stage).where(
                activities.c.company_id == company_id,
                activities.c.kind == "stage_change",
                activities.c.deal_id.is_not(None),
            )
        ).all()
        follow_rows = conn.execute(
            activity_select(company_id)
            .where(
                activities.c.follow_up_date.is_not(None),
                activities.c.follow_up_done == 0,
                activities.c.follow_up_date <= soon,
            )
            .order_by(activities.c.follow_up_date, activities.c.id)
        ).all()
        recent_rows = conn.execute(
            activity_select(company_id)
            .order_by(activities.c.happened_at.desc(), activities.c.id.desc())
            .limit(10)
        ).all()

    in_period = lambda d: d[:7] in months and d <= t
    by_month: dict[str, MonthTotals] = {
        m: {
            "month": m,
            "revenue_cents": 0,
            "won": 0,
            "lost": 0,
            "expected_cents": 0,
            "future": m > t[:7],
        }
        for m in months
    }
    for d in all_deals:
        m = d["close_date"][:7]
        if m not in by_month:
            continue
        if d["stage"] == "won" and in_period(d["close_date"]):
            by_month[m]["revenue_cents"] += d["value_cents"]
            by_month[m]["won"] += 1
        elif d["stage"] == "lost" and in_period(d["close_date"]):
            by_month[m]["lost"] += 1
        elif d["stage"] in OPEN_STAGES:
            by_month[m]["expected_cents"] += expected_cents(d["value_cents"], d["probability"])

    won = sum(m["won"] for m in by_month.values())
    lost = sum(m["lost"] for m in by_month.values())
    open_deals = [d for d in all_deals if d["stage"] in OPEN_STAGES]
    by_stage: list[StageTotals] = [
        {
            "stage": s,
            "count": len(col := [d for d in open_deals if d["stage"] == s]),
            "value_cents": sum(d["value_cents"] for d in col),
            "expected_cents": sum(expected_cents(d["value_cents"], d["probability"]) for d in col),
        }
        for s in OPEN_STAGES
    ]

    history: dict[int, list] = {}
    for deal_id, a, b in changes:
        history.setdefault(deal_id, []).append((a, b))
    created = [d for d in all_deals if start <= d["created_at"][:10] <= t]

    follow_ups = {"overdue": [], "today": [], "upcoming": []}
    for r in follow_rows:
        a = activity_out(r)
        key = (
            "overdue"
            if a["follow_up_date"] < t
            else "today"
            if a["follow_up_date"] == t
            else "upcoming"
        )
        follow_ups[key].append(a)

    return {
        "period": period,
        "today": t,
        "months": list(by_month.values()),
        "revenue_won_cents": sum(m["revenue_cents"] for m in by_month.values()),
        "deals_won": won,
        "deals_lost": lost,
        "win_rate_percent": half_up_percent(won, won + lost),
        "open": {
            "count": len(open_deals),
            "value_cents": sum(d["value_cents"] for d in open_deals),
            "expected_cents": sum(s["expected_cents"] for s in by_stage),
            "late_count": sum(1 for d in open_deals if d["close_date"] < t),
            "by_stage": by_stage,
        },
        "funnel": funnel(created, history),
        "follow_ups": follow_ups,
        "overdue_count": len(follow_ups["overdue"]),
        "recent": [activity_out(r) for r in recent_rows],
        "stages": STAGE_KEYS,
    }
