"""What the reports read: balances and months, and their routes."""

import re
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator
from sqlalchemy import ColumnElement, Connection, func, select

from ordo import db, settings
from ordo.accounting.journal import ACCOUNTS
from ordo.accounting.tables import journal_entries, journal_lines
from ordo.billing.documents import iso_date, not_before
from ordo.companies import CompanyId
from ordo.errors import ApiError, Text

router = APIRouter(prefix="/accounting")

UNKNOWN_ACCOUNT = "This account doesn't exist."
MAX_MONTHS = 120
# A ledger's `on` can't be before this: Profit and loss's earliest period starts here too, and a
# year below 1000 isn't a four-digit YYYY-MM-DD.
EARLIEST_DAY = "1000-01-01"
TOO_MANY_MONTHS = "Choose at most 120 months"

entry, line = journal_entries, journal_lines
# The largest id a query may name: a bigger one overflows the database's integer, which is a 500, not an answer.
MAX_ID = 2**31 - 1
NEWEST_FIRST = (entry.c.entry_date.desc(), entry.c.id.desc())
# Every query reads the company's entries only, and a line only through its entry.
LINES = line.join(entry, entry.c.id == line.c.entry_id)


def lines_on(company_id: int, account: str) -> list[ColumnElement[bool]]:
    return [entry.c.company_id == company_id, line.c.account == account]


def entry_ids_on(company_id: int, account: str):
    return select(line.c.entry_id).select_from(LINES).where(*lines_on(company_id, account))


def balance(conn: Connection, company_id: int, account: str, on: str) -> int:
    """Debits minus credits on the account, for entries dated on or before `on`."""
    total = conn.execute(
        select(func.coalesce(func.sum(line.c.debit_cents - line.c.credit_cents), 0))
        .select_from(LINES)
        .where(*lines_on(company_id, account), entry.c.entry_date <= on)
    ).scalar_one()
    return int(total)


def months_between(start: str, end: str) -> list[str]:
    """Every month from start to end, both YYYY-MM and inclusive."""
    first, last = month_index(start), month_index(end)
    return [month_name(n) for n in range(first, last + 1)]


def month_index(month: str) -> int:
    year, number = month.split("-")
    return int(year) * 12 + int(number) - 1


def month_name(index: int) -> str:
    """YYYY-MM, the year in four digits as the stored dates have it: 999 is 0999."""
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def monthly(conn: Connection, company_id: int, account: str, start: str, end: str) -> list[dict]:
    """Debits and credits on the account in each month from start to end, empty months as zero."""
    month = func.substr(entry.c.entry_date, 1, 7)
    rows = conn.execute(
        select(
            month.label("month"),
            func.sum(line.c.debit_cents).label("debit_cents"),
            func.sum(line.c.credit_cents).label("credit_cents"),
        )
        .select_from(LINES)
        .where(*lines_on(company_id, account), month >= start, month <= end)
        .group_by(month)
    )
    totals = {r.month: (int(r.debit_cents), int(r.credit_cents)) for r in rows}
    return [
        {
            "month": m,
            "debit_cents": totals.get(m, (0, 0))[0],
            "credit_cents": totals.get(m, (0, 0))[1],
        }
        for m in months_between(start, end)
    ]


def _month(v: str | None) -> str:
    if v is None or not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", v):
        raise ValueError("Choose a month")
    return v


class OnQuery(BaseModel):
    model_config = ConfigDict(validate_default=True)

    on: Text = None

    @field_validator("on")
    @classmethod
    def _on(cls, v):
        if v is None:
            return settings.today().isoformat()
        day = iso_date(v, "Choose a date")
        # The books start in the year 1000, as Profit and loss's earliest period does.
        if day < EARLIEST_DAY:
            raise ValueError("Choose a date")
        return day


class MonthsQuery(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    start: Text = Field(alias="from")
    end: Text = Field(alias="to")

    @field_validator("start")
    @classmethod
    def _start(cls, v):
        return _month(v)

    @field_validator("end")
    @classmethod
    def _end(cls, v, info: ValidationInfo):
        v = _month(v)
        v = not_before(v, info, "start", "Choose a month on or after the start month")
        start = info.data.get("start")
        if start is not None and month_index(v) - month_index(start) + 1 > MAX_MONTHS:
            raise ValueError(TOO_MANY_MONTHS)
        return v


def known(account: str) -> str:
    if account not in ACCOUNTS:
        raise ApiError(404, "not_found", UNKNOWN_ACCOUNT)
    return account


@router.get("/accounts")
def list_accounts(q: Annotated[OnQuery, Query()], company_id: CompanyId):
    with db.read() as conn:
        return [
            {"account": account, "balance_cents": balance(conn, company_id, account, str(q.on))}
            for account in ACCOUNTS
        ]


@router.get("/accounts/{account}/months")
def account_months(account: str, q: Annotated[MonthsQuery, Query()], company_id: CompanyId):
    known(account)
    with db.read() as conn:
        return monthly(conn, company_id, account, str(q.start), str(q.end))
