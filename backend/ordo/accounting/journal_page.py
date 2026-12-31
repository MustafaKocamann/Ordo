"""The Journal's page of entries and an account's entries, with their routes."""

from collections.abc import Callable, Sequence
from typing import Annotated, Literal, NamedTuple

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator
from sqlalchemy import ColumnElement, Connection, RowMapping, and_, func, or_, select

from ordo import db
from ordo.accounting.journal import ACCOUNTS
from ordo.accounting.reports import LINES, MAX_ID, NEWEST_FIRST, entry, entry_ids_on, known, line
from ordo.billing.documents import iso_date, not_before
from ordo.billing.tables import bills, invoices
from ordo.companies import CompanyId
from ordo.crm.search import fold
from ordo.errors import Text, invalid

router = APIRouter(prefix="/accounting")

SOURCE_TABLES = {"invoice": invoices, "bill": bills}
INVALID = "This value isn't valid"

# The Journal's one group of accounts, for the Balance sheet's Profit to date: Revenue and the ten
# expense accounts. Only the Journal takes it; every other route takes the chart's accounts.
GROUPS = {
    "revenue_and_expenses": ("revenue", *(a for a in ACCOUNTS if a.startswith("expense_"))),
}


def entries(conn: Connection, company_id: int, account: str, start: str, end: str) -> list[dict]:
    """The entries with a line on the account, dated start to end, newest first, shaped by _shape."""
    rows = (
        conn.execute(
            select(entry)
            .where(
                entry.c.company_id == company_id,
                entry.c.id.in_(entry_ids_on(company_id, account)),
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
        .where(line.c.entry_id.in_(list(lines_of)))
        .order_by(line.c.id)
    ):
        lines_of[r.entry_id].append(
            {"account": r.account, "debit_cents": r.debit_cents, "credit_cents": r.credit_cents}
        )
    source = sources(conn, company_id, rows)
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


def sources(
    conn: Connection, company_id: int, rows: Sequence[RowMapping]
) -> Callable[[RowMapping], dict]:
    """Shapes a row's source, reading which of the company's invoices and bills still exist in
    one query each."""
    still_there = {
        kind: set(
            conn.execute(
                select(table.c.id).where(
                    table.c.company_id == company_id,
                    table.c.id.in_([r["source_id"] for r in rows if r["source_kind"] == kind]),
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
    entry_id: int | None = None
    # The entry a page starts after, as (entry_date, id): the entries that follow it in the list's
    # order. It moves where a page starts, not what matches, so `total` ignores it.
    before: tuple[str, int] | None = None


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
    if f.entry_id is not None:
        where.append(entry.c.id == f.entry_id)
    if f.source is not None:
        where += [entry.c.source_kind == f.source[0], entry.c.source_id == f.source[1]]
    return where


def _follows(before: tuple[str, int]) -> ColumnElement[bool]:
    """Entries after (entry_date, id) in the newest-first order: an earlier date, or the same
    date and a smaller id."""
    date, entry_id = before
    return or_(entry.c.entry_date < date, and_(entry.c.entry_date == date, entry.c.id < entry_id))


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
    the same way on SQLite and Postgres; only each candidate's id, date, label and event are read for it.
    """
    where = _filters(company_id, filters)
    before = filters.before
    query = fold(search.strip())
    if query:
        candidates = conn.execute(
            select(entry.c.id, entry.c.entry_date, entry.c.source_label, entry.c.event)
            .where(*where)
            .order_by(*NEWEST_FIRST)
        )
        matches = [
            (r.entry_date, r.id)
            for r in candidates
            if query in fold(r.source_label) or r.event in events
        ]
        total = len(matches)
        after = [key for key in matches if before is None or key < before]
        page = select(entry).where(
            entry.c.company_id == company_id,
            entry.c.id.in_([i for _, i in after[offset : offset + limit]]),
        )
    else:
        total = conn.execute(select(func.count()).select_from(entry).where(*where)).scalar_one()
        if before is not None:
            where.append(_follows(before))
        page = select(entry).where(*where).limit(limit).offset(offset)
    rows = conn.execute(page.order_by(*NEWEST_FIRST)).mappings().all()
    return {"total": total, "entries": _shape(conn, company_id, rows)}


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
    source_id: int | None = Field(None, alias="id", le=MAX_ID)
    entry_id: int | None = Field(None, alias="entry", ge=1, le=MAX_ID)
    before_date: Text = None
    before_id: int | None = Field(None, le=MAX_ID)
    limit: int = Field(50, ge=1, le=100)
    offset: int = Field(0, ge=0, le=MAX_ID)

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

    @field_validator("before_date")
    @classmethod
    def _before_date(cls, v):
        return _optional_date(v)

    def before(self) -> tuple[str, int] | None:
        """The entry a page starts after: its date and id come together or not at all."""
        if self.before_date is None and self.before_id is None:
            return None
        if self.before_date is None or self.before_id is None:
            raise invalid({"before_date" if self.before_date is None else "before_id": INVALID})
        return (self.before_date, self.before_id)

    def source(self) -> tuple[str, int] | None:
        """The one invoice or bill asked for: kind and id come together or not at all."""
        if self.kind is None and self.source_id is None:
            return None
        if self.kind is None or self.source_id is None:
            raise invalid({"kind" if self.kind is None else "id": INVALID})
        return (self.kind, self.source_id)


def _journal_account(account: str) -> str:
    """The Journal takes one of the chart's accounts or one of its GROUPS."""
    return account if account in GROUPS else known(account)


@router.get("/entries")
def account_entries(q: Annotated[EntriesQuery, Query()], company_id: CompanyId):
    known(q.account)
    with db.read() as conn:
        return entries(conn, company_id, q.account, str(q.start), str(q.end))


@router.get("/journal")
def journal_entries_page(q: Annotated[JournalQuery, Query()], company_id: CompanyId):
    filters = JournalFilters(
        account=None if q.account is None else _journal_account(q.account),
        start=q.start,
        end=q.end,
        source=q.source(),
        before=q.before(),
        entry_id=q.entry_id,
    )
    events = frozenset(name for name in (q.events or "").split(",") if name)
    with db.read() as conn:
        return journal(conn, company_id, filters, q.q or "", events, q.limit, q.offset)
