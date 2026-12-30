"""The balance sheet: what the business owns and owes at the end of each of 12 days, from the books."""

import calendar
from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import Connection, func, select

from ordo import db
from ordo.accounting.profit_loss import EXPENSES
from ordo.accounting.reports import LINES, OnQuery, entry, line
from ordo.companies import CompanyId

router = APIRouter(prefix="/accounting")

DAYS = 12
# Each figure: the accounts it adds up, and the sign that writes it as the sheet shows it. Cash and
# Receivable are debit balances; what's owed and the owner's share are credit balances, written
# positive. Profit to date is Revenue less every expense, over every entry up to the day: the books
# are never closed.
FIGURES = {
    "cash_cents": (("cash",), 1),
    "receivable_cents": (("receivable",), 1),
    "payable_cents": (("payable",), -1),
    "tax_payable_cents": (("tax_payable",), -1),
    "owners_equity_cents": (("owners_equity",), -1),
    "profit_cents": (("revenue", *EXPENSES), -1),
}


def days(on: str) -> list[str]:
    """The last day of each of the 11 months before on's month, then `on`, oldest first."""
    last = int(on[:4]) * 12 + int(on[5:7]) - 1
    ends = []
    for n in range(last - DAYS + 1, last):
        year, month = divmod(n, 12)
        ends.append(f"{year:04d}-{month + 1:02d}-{calendar.monthrange(year, month + 1)[1]:02d}")
    return [*ends, on]


def balance_sheet(conn: Connection, company_id: int, on: str) -> dict:
    """Each figure at the end of each of the 12 days, from one grouped query.

    Every line up to `on` is summed by month and account; a month-end day takes the months up to
    its own, and the last day, `on`, takes them all, its own month counted only up to `on`.
    """
    month = func.substr(entry.c.entry_date, 1, 7)
    rows = conn.execute(
        select(
            month.label("month"),
            line.c.account,
            func.sum(line.c.debit_cents - line.c.credit_cents).label("net_cents"),
        )
        .select_from(LINES)
        .where(entry.c.company_id == company_id, entry.c.entry_date <= on)
        .group_by(month, line.c.account)
    )
    net = [(r.month, r.account, int(r.net_cents)) for r in rows]

    def figure(day: str, accounts: tuple[str, ...], sign: int) -> int:
        return sign * sum(cents for m, a, cents in net if m <= day[:7] and a in accounts)

    return {
        "on": on,
        "days": [
            {"day": day, **{name: figure(day, *rule) for name, rule in FIGURES.items()}}
            for day in days(on)
        ],
    }


@router.get("/balance-sheet")
def balance_sheet_days(q: Annotated[OnQuery, Query()], company_id: CompanyId):
    with db.read() as conn:
        return balance_sheet(conn, company_id, str(q.on))
