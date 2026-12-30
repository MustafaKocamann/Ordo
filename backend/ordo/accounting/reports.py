"""What the reports read: balances, months, entries and the journal, and their routes."""

import re
from collections.abc import Callable, Sequence
from datetime import date, timedelta
from typing import Annotated, Literal, NamedTuple

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator
from sqlalchemy import ColumnElement, Connection, RowMapping, func, select

from ordo import db, settings
from ordo.accounting.journal import ACCOUNTS
from ordo.accounting.tables import journal_entries, journal_lines
from ordo.billing.documents import iso_date, not_before
from ordo.billing.tables import bills, invoices
from ordo.companies import CompanyId
from ordo.crm.search import fold
from ordo.errors import ApiError, Text, invalid

router = APIRouter(prefix="/accounting")

UNKNOWN_ACCOUNT = "This account doesn't exist."
MAX_MONTHS = 120
# A ledger's `on` can't be before this: Profit and loss's earliest period starts here too, and a
# year below 1000 isn't a four-digit YYYY-MM-DD.
EARLIEST_DAY = "1000-01-01"
TOO_MANY_MONTHS = "Choose at most 120 months"
SOURCE_TABLES = {"invoice": invoices, "bill": bills}
INVALID = "This value isn't valid"

# The Journal's one group of accounts, for the Balance sheet's Profit to date: Revenue and the ten
# expense accounts. Only the Journal takes it; every other route takes the chart's accounts.
GROUPS = {
    "revenue_and_expenses": ("revenue", *(a for a in ACCOUNTS if a.startswith("expense_"))),
}

entry, line = journal_entries, journal_lines
NEWEST_FIRST = (entry.c.entry_date.desc(), entry.c.id.desc())
# Every query reads the company's entries only, and a line only through its entry.
LINES = line.join(entry, entry.c.id == line.c.entry_id)


def _lines_on(company_id: int, account: str) -> list[ColumnElement[bool]]:
    return [entry.c.company_id == company_id, line.c.account == account]


def _entry_ids_on(company_id: int, account: str):
    return select(line.c.entry_id).select_from(LINES).where(*_lines_on(company_id, account))


def balance(conn: Connection, company_id: int, account: str, on: str) -> int:
    """Debits minus credits on the account, for entries dated on or before `on`."""
    total = conn.execute(
        select(func.coalesce(func.sum(line.c.debit_cents - line.c.credit_cents), 0))
        .select_from(LINES)
        .where(*_lines_on(company_id, account), entry.c.entry_date <= on)
    ).scalar_one()
    return int(total)


def months_between(start: str, end: str) -> list[str]:
    """Every month from start to end, both YYYY-MM and inclusive."""
    first, last = _index(start), _index(end)
    return [_month_name(n) for n in range(first, last + 1)]


def _index(month: str) -> int:
    year, number = month.split("-")
    return int(year) * 12 + int(number) - 1


def _month_name(index: int) -> str:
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
        .where(*_lines_on(company_id, account), month >= start, month <= end)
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


def entries(conn: Connection, company_id: int, account: str, start: str, end: str) -> list[dict]:
    """The entries with a line on the account, dated start to end, newest first, shaped by _shape."""
    rows = (
        conn.execute(
            select(entry)
            .where(
                entry.c.company_id == company_id,
                entry.c.id.in_(_entry_ids_on(company_id, account)),
                entry.c.entry_date.between(start, end),
            )
            .order_by(*NEWEST_FIRST)
        )
        .mappings()
        .all()
    )
    return _shape(conn, company_id, rows)


def _shape(conn: Connection, company_id: int, rows: Sequence[RowMapping]) -> list[dict]:
    """Each entry row with all of its lines and its source, `exists` saying whether it's still there.

    The rows are the company's entries already. The lines and the sources are read in one query
    each, however many entries.
    """
    lines_of: dict[int, list[dict]] = {row["id"]: [] for row in rows}
    for r in conn.execute(
        select(line.c.entry_id, line.c.account, line.c.debit_cents, line.c.credit_cents)
        .where(line.c.entry_id.in_(lines_of))
        .order_by(line.c.id)
    ):
        lines_of[r.entry_id].append(
            {"account": r.account, "debit_cents": r.debit_cents, "credit_cents": r.credit_cents}
        )
    source = _sources(conn, company_id, rows)
    return [
        {
            "id": r["id"],
            "entry_date": r["entry_date"],
            "event": r["event"],
            "reverses_id": r["reverses_id"],
            "created_at": r["created_at"],
            "created_by": r["created_by"],
            "lines": lines_of[r["id"]],
            "source": source(r),
        }
        for r in rows
    ]


def _sources(
    conn: Connection, company_id: int, rows: Sequence[RowMapping]
) -> Callable[[RowMapping], dict]:
    """Shapes a row's source, reading which of the company's invoices and bills still exist in
    one query each."""
    still_there = {
        kind: set(
            conn.execute(
                select(table.c.id).where(
                    table.c.company_id == company_id,
                    table.c.id.in_({r["source_id"] for r in rows if r["source_kind"] == kind}),
                )
            ).scalars()
        )
        for kind, table in SOURCE_TABLES.items()
    }

    def source(r: RowMapping) -> dict:
        return {
            "kind": r["source_kind"],
            "id": r["source_id"],
            "label": r["source_label"],
            "exists": r["source_id"] in still_there[r["source_kind"]],
        }

    return source


class JournalFilters(NamedTuple):
    """Which entries the journal keeps; each one left as None keeps them all."""

    account: str | None = None
    start: str | None = None
    end: str | None = None
    source: tuple[str, int] | None = None


def _filters(company_id: int, f: JournalFilters) -> list[ColumnElement[bool]]:
    where: list[ColumnElement[bool]] = [entry.c.company_id == company_id]
    if f.account is not None:
        accounts = GROUPS.get(f.account, (f.account,))
        with_a_line = select(line.c.entry_id).select_from(LINES)
        where.append(
            entry.c.id.in_(
                with_a_line.where(entry.c.company_id == company_id, line.c.account.in_(accounts))
            )
        )
    if f.start is not None:
        where.append(entry.c.entry_date >= f.start)
    if f.end is not None:
        where.append(entry.c.entry_date <= f.end)
    if f.source is not None:
        where += [entry.c.source_kind == f.source[0], entry.c.source_id == f.source[1]]
    return where


def journal(
    conn: Connection,
    company_id: int,
    filters: JournalFilters,
    search: str = "",
    events: frozenset[str] = frozenset(),
    limit: int = 50,
    offset: int = 0,
) -> dict:
    """The entries that match, newest first, `limit` of them from `offset`, and how many match.

    A search keeps the entries whose folded source label holds it, and those whose event is one of
    `events` (the page names them from its own words). It is matched here, not in SQL, so it folds
    the same way on SQLite and Postgres; only each candidate's id, label and event are read for it.
    """
    where = _filters(company_id, filters)
    query = fold(search.strip())
    if query:
        candidates = conn.execute(
            select(entry.c.id, entry.c.source_label, entry.c.event)
            .where(*where)
            .order_by(*NEWEST_FIRST)
        )
        matches = [r.id for r in candidates if query in fold(r.source_label) or r.event in events]
        total = len(matches)
        page = select(entry).where(
            entry.c.company_id == company_id, entry.c.id.in_(matches[offset : offset + limit])
        )
    else:
        total = conn.execute(select(func.count()).select_from(entry).where(*where)).scalar_one()
        page = select(entry).where(*where).limit(limit).offset(offset)
    rows = conn.execute(page.order_by(*NEWEST_FIRST)).mappings().all()
    return {"total": total, "entries": _shape(conn, company_id, rows)}


def month_ends(
    conn: Connection, company_id: int, account: str, on: str, closing: int
) -> list[dict]:
    """The account's balance at the end of each of the 12 months ending with on's month.

    The last one is `closing`, the balance at `on`: monthly() counts the whole of on's month.
    """
    last = on[:7]
    first = _month_name(_index(last) - 11)
    before = (date.fromisoformat(f"{first}-01") - timedelta(days=1)).isoformat()
    running = balance(conn, company_id, account, before)
    ends = []
    for m in monthly(conn, company_id, account, first, last):
        running += m["debit_cents"] - m["credit_cents"]
        ends.append({"month": m["month"], "balance_cents": running})
    ends[-1]["balance_cents"] = closing
    return ends


def ledger(
    conn: Connection, company_id: int, account: str, on: str, limit: int, offset: int
) -> dict:
    """The account's lines dated on or before `on`, newest first, `limit` of them from `offset`.

    Each line's `balance_cents` is the account's balance after it: a window sum over every line in
    date, entry and line order, so a later page carries on from the real balance, not from zero.
    """
    closing = balance(conn, company_id, account, on)
    on_account = LINES
    where = (*_lines_on(company_id, account), entry.c.entry_date <= on)
    running = func.sum(line.c.debit_cents - line.c.credit_cents).over(
        order_by=(entry.c.entry_date, entry.c.id, line.c.id), rows=(None, 0)
    )
    total = conn.execute(select(func.count()).select_from(on_account).where(*where)).scalar_one()
    rows = (
        conn.execute(
            select(
                entry.c.id,
                entry.c.entry_date,
                entry.c.event,
                entry.c.reverses_id,
                entry.c.source_kind,
                entry.c.source_id,
                entry.c.source_label,
                line.c.debit_cents,
                line.c.credit_cents,
                running.label("balance_cents"),
            )
            .select_from(on_account)
            .where(*where)
            .order_by(*NEWEST_FIRST, line.c.id.desc())
            .limit(limit)
            .offset(offset)
        )
        .mappings()
        .all()
    )
    source = _sources(conn, company_id, rows)
    return {
        "account": account,
        "on": on,
        "balance_cents": closing,
        "months": month_ends(conn, company_id, account, on, closing),
        "total": total,
        "lines": [
            {
                "id": r["id"],
                "entry_date": r["entry_date"],
                "event": r["event"],
                "reverses_id": r["reverses_id"],
                "source": source(r),
                "debit_cents": r["debit_cents"],
                "credit_cents": r["credit_cents"],
                # A sum of BIGINT is NUMERIC on Postgres.
                "balance_cents": int(r["balance_cents"]),
            }
            for r in rows
        ],
    }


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


class LedgerQuery(OnQuery):
    limit: int = Field(50, ge=1, le=100)
    offset: int = Field(0, ge=0)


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


def _optional_date(v: str | None) -> str | None:
    return None if v is None else iso_date(v, "Choose a date")


class JournalQuery(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    account: Text = None
    start: Text = Field(None, alias="from")
    end: Text = Field(None, alias="to")
    q: Text = None
    events: Text = None
    kind: Literal["invoice", "bill"] | None = None
    source_id: int | None = Field(None, alias="id")
    limit: int = Field(50, ge=1, le=100)
    offset: int = Field(0, ge=0)

    @field_validator("start")
    @classmethod
    def _start(cls, v):
        return _optional_date(v)

    @field_validator("end")
    @classmethod
    def _end(cls, v, info: ValidationInfo):
        v = _optional_date(v)
        if v is None:
            return v
        return not_before(v, info, "start", "Choose a date on or after the start date")

    def source(self) -> tuple[str, int] | None:
        """The one invoice or bill asked for: kind and id come together or not at all."""
        if self.kind is None and self.source_id is None:
            return None
        if self.kind is None or self.source_id is None:
            raise invalid({"kind" if self.kind is None else "id": INVALID})
        return (self.kind, self.source_id)


def _known(account: str) -> str:
    if account not in ACCOUNTS:
        raise ApiError(404, "not_found", UNKNOWN_ACCOUNT)
    return account


def _journal_account(account: str) -> str:
    """The Journal takes one of the chart's accounts or one of its GROUPS."""
    return account if account in GROUPS else _known(account)


@router.get("/accounts")
def list_accounts(q: Annotated[OnQuery, Query()], company_id: CompanyId):
    with db.read() as conn:
        return [
            {"account": account, "balance_cents": balance(conn, company_id, account, str(q.on))}
            for account in ACCOUNTS
        ]


@router.get("/accounts/{account}/months")
def account_months(account: str, q: Annotated[MonthsQuery, Query()], company_id: CompanyId):
    _known(account)
    with db.read() as conn:
        return monthly(conn, company_id, account, str(q.start), str(q.end))


@router.get("/accounts/{account}/ledger")
def account_ledger(account: str, q: Annotated[LedgerQuery, Query()], company_id: CompanyId):
    _known(account)
    with db.read() as conn:
        return ledger(conn, company_id, account, str(q.on), q.limit, q.offset)


@router.get("/entries")
def account_entries(q: Annotated[EntriesQuery, Query()], company_id: CompanyId):
    _known(q.account)
    with db.read() as conn:
        return entries(conn, company_id, q.account, str(q.start), str(q.end))


@router.get("/journal")
def journal_entries_page(q: Annotated[JournalQuery, Query()], company_id: CompanyId):
    filters = JournalFilters(
        account=None if q.account is None else _journal_account(q.account),
        start=q.start,
        end=q.end,
        source=q.source(),
    )
    events = frozenset(name for name in (q.events or "").split(",") if name)
    with db.read() as conn:
        return journal(conn, company_id, filters, q.q or "", events, q.limit, q.offset)
