"""An account's ledger: its lines with a running balance, and its balance at each month's end."""

from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import Connection, func, select

from ordo import db
from ordo.accounting.journal_page import sources
from ordo.accounting.reports import (
    LINES,
    NEWEST_FIRST,
    OnQuery,
    balance,
    entry,
    known,
    line,
    lines_on,
    month_index,
    month_name,
    monthly,
)
from ordo.companies import CompanyId

router = APIRouter(prefix="/accounting")


def month_ends(
    conn: Connection, company_id: int, account: str, on: str, closing: int
) -> list[dict]:
    """The account's balance at the end of each of the 12 months ending with on's month.

    The last one is `closing`, the balance at `on`: monthly() counts the whole of on's month.
    """
    last = on[:7]
    first = month_name(month_index(last) - 11)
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
    where = (*lines_on(company_id, account), entry.c.entry_date <= on)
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
    source = sources(conn, company_id, rows)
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


class LedgerQuery(OnQuery):
    limit: int = Field(50, ge=1, le=100)
    offset: int = Field(0, ge=0)


@router.get("/accounts/{account}/ledger")
def account_ledger(account: str, q: Annotated[LedgerQuery, Query()], company_id: CompanyId):
    known(account)
    with db.read() as conn:
        return ledger(conn, company_id, account, str(q.on), q.limit, q.offset)
