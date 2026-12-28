"""Profit and loss: each month's revenue and each category's expenses, read from the books."""

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import Connection, func, select

from ordo import db
from ordo.accounting.journal import ACCOUNTS
from ordo.accounting.reports import LINES, MonthsQuery, entry, line, months_between
from ordo.companies import CompanyId

router = APIRouter(prefix="/accounting")

PREFIX = "expense_"
# The expense accounts in the chart's order, which is billing's order of categories (billing
# can't be imported here: it imports the journal).
EXPENSES = [a for a in ACCOUNTS if a.startswith(PREFIX)]


def profit_and_loss(conn: Connection, company_id: int, start: str, end: str) -> list[dict]:
    """Revenue (credits less debits) and each expense (debits less credits), month by month.

    A reversal is dated by the entry it reverses, so it nets out in that entry's month.
    """
    month = func.substr(entry.c.entry_date, 1, 7)
    rows = conn.execute(
        select(
            month.label("month"),
            line.c.account,
            func.sum(line.c.debit_cents - line.c.credit_cents).label("net_cents"),
        )
        .select_from(LINES)
        .where(
            entry.c.company_id == company_id,
            line.c.account.in_(["revenue", *EXPENSES]),
            month >= start,
            month <= end,
        )
        .group_by(month, line.c.account)
    )
    net = {(r.month, r.account): int(r.net_cents) for r in rows}
    return [
        {
            "month": m,
            "revenue_cents": -net.get((m, "revenue"), 0),
            "expenses": {a.removeprefix(PREFIX): net.get((m, a), 0) for a in EXPENSES},
        }
        for m in months_between(start, end)
    ]


@router.get("/profit-and-loss")
def profit_and_loss_months(q: Annotated[MonthsQuery, Query()], company_id: CompanyId):
    with db.read() as conn:
        return profit_and_loss(conn, company_id, str(q.start), str(q.end))
