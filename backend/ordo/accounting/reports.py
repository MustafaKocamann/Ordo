"""What the reports read: an account's balance, its months and its entries, and their routes."""

import re
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator
from sqlalchemy import Connection, func, select

from ordo import db, settings
from ordo.accounting.journal import ACCOUNTS
from ordo.accounting.tables import journal_entries, journal_lines
from ordo.billing.documents import iso_date, not_before
from ordo.billing.tables import bills, invoices
from ordo.errors import ApiError, Text

router = APIRouter(prefix="/accounting")

UNKNOWN_ACCOUNT = "This account doesn't exist."
MAX_MONTHS = 120
TOO_MANY_MONTHS = "Choose at most 120 months"
SOURCE_TABLES = {"invoice": invoices, "bill": bills}

entry, line = journal_entries, journal_lines


def balance(conn: Connection, account: str, on: str) -> int:
    """Debits minus credits on the account, for entries dated on or before `on`."""
    total = conn.execute(
        select(func.coalesce(func.sum(line.c.debit_cents - line.c.credit_cents), 0))
        .select_from(line.join(entry, entry.c.id == line.c.entry_id))
        .where(line.c.account == account, entry.c.entry_date <= on)
    ).scalar_one()
    return int(total)


def _months(start: str, end: str) -> list[str]:
    """Every month from start to end, both YYYY-MM and inclusive."""
    first, last = _index(start), _index(end)
    return [f"{n // 12}-{n % 12 + 1:02d}" for n in range(first, last + 1)]


def _index(month: str) -> int:
    year, number = month.split("-")
    return int(year) * 12 + int(number) - 1


def monthly(conn: Connection, account: str, start: str, end: str) -> list[dict]:
    """Debits and credits on the account in each month from start to end, empty months as zero."""
    month = func.substr(entry.c.entry_date, 1, 7)
    rows = conn.execute(
        select(
            month.label("month"),
            func.sum(line.c.debit_cents).label("debit_cents"),
            func.sum(line.c.credit_cents).label("credit_cents"),
        )
        .select_from(line.join(entry, entry.c.id == line.c.entry_id))
        .where(line.c.account == account, month >= start, month <= end)
        .group_by(month)
    )
    totals = {r.month: (int(r.debit_cents), int(r.credit_cents)) for r in rows}
    return [
        {
            "month": m,
            "debit_cents": totals.get(m, (0, 0))[0],
            "credit_cents": totals.get(m, (0, 0))[1],
        }
        for m in _months(start, end)
    ]


def entries(conn: Connection, account: str, start: str, end: str) -> list[dict]:
    """The entries with a line on the account, dated start to end, newest first.

    Each has all of its lines and its source, with `exists` saying whether that invoice or bill is
    still there. The lines and the sources are read in one query each, however many entries.
    """
    on_account = select(line.c.entry_id).where(line.c.account == account)
    rows = (
        conn.execute(
            select(entry)
            .where(entry.c.id.in_(on_account), entry.c.entry_date.between(start, end))
            .order_by(entry.c.entry_date.desc(), entry.c.id.desc())
        )
        .mappings()
        .all()
    )
    lines_of: dict[int, list[dict]] = {row["id"]: [] for row in rows}
    for r in conn.execute(
        select(line.c.entry_id, line.c.account, line.c.debit_cents, line.c.credit_cents)
        .where(line.c.entry_id.in_(lines_of))
        .order_by(line.c.id)
    ):
        lines_of[r.entry_id].append(
            {"account": r.account, "debit_cents": r.debit_cents, "credit_cents": r.credit_cents}
        )
    still_there = {
        kind: set(
            conn.execute(
                select(table.c.id).where(
                    table.c.id.in_({r["source_id"] for r in rows if r["source_kind"] == kind})
                )
            ).scalars()
        )
        for kind, table in SOURCE_TABLES.items()
    }
    return [
        {
            "id": r["id"],
            "entry_date": r["entry_date"],
            "event": r["event"],
            "reverses_id": r["reverses_id"],
            "created_at": r["created_at"],
            "created_by": r["created_by"],
            "lines": lines_of[r["id"]],
            "source": {
                "kind": r["source_kind"],
                "id": r["source_id"],
                "label": r["source_label"],
                "exists": r["source_id"] in still_there[r["source_kind"]],
            },
        }
        for r in rows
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
        return settings.today().isoformat() if v is None else iso_date(v, "Choose a date")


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
        if start is not None and _index(v) - _index(start) + 1 > MAX_MONTHS:
            raise ValueError(TOO_MANY_MONTHS)
        return v


class EntriesQuery(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    account: str
    start: Text = Field(alias="from")
    end: Text = Field(alias="to")

    @field_validator("start")
    @classmethod
    def _start(cls, v):
        return iso_date(v, "Choose a date")

    @field_validator("end")
    @classmethod
    def _end(cls, v, info: ValidationInfo):
        v = iso_date(v, "Choose a date")
        return not_before(v, info, "start", "Choose a date on or after the start date")


def _known(account: str) -> str:
    if account not in ACCOUNTS:
        raise ApiError(404, "not_found", UNKNOWN_ACCOUNT)
    return account


@router.get("/accounts")
def list_accounts(q: Annotated[OnQuery, Query()]):
    with db.engine().connect() as conn:
        return [
            {"account": account, "balance_cents": balance(conn, account, str(q.on))}
            for account in ACCOUNTS
        ]


@router.get("/accounts/{account}/months")
def account_months(account: str, q: Annotated[MonthsQuery, Query()]):
    _known(account)
    with db.engine().connect() as conn:
        return monthly(conn, account, str(q.start), str(q.end))


@router.get("/entries")
def account_entries(q: Annotated[EntriesQuery, Query()]):
    _known(q.account)
    with db.engine().connect() as conn:
        return entries(conn, q.account, str(q.start), str(q.end))
