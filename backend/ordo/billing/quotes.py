"""Quotes: priced offers to an organization, their statuses and routes."""

from fastapi import APIRouter, Response
from pydantic import ValidationInfo, field_validator
from sqlalchemy import Connection, select

from ordo import db, errors, settings
from ordo.auth import CurrentUser, changed
from ordo.billing import invoices
from ordo.billing.documents import (
    LOCKED,
    SEND_DRAFTS_ONLY,
    TERM_DAYS,
    DocumentIn,
    Kind,
    check_links,
    in_days,
    iso_date,
    not_before,
    require_status,
)
from ordo.billing.tables import invoices as invoices_table
from ordo.billing.tables import quote_lines, quotes
from ordo.errors import Text

router = APIRouter(prefix="/quotes")
QUOTES = Kind(quotes, quote_lines, "quote")

ACCEPT_SENT_ONLY = "Only a sent quote can be marked as accepted."
DECLINE_OPEN_ONLY = "Only a draft or sent quote can be declined."
INVOICE_ACCEPTED_ONLY = "Only an accepted quote can be invoiced."
ALREADY_INVOICED = "This quote has already been invoiced."


class QuoteIn(DocumentIn):
    expiry_date: Text = None

    @field_validator("expiry_date")
    @classmethod
    def _expiry(cls, v, info: ValidationInfo):
        v = iso_date(v, "Choose a date")
        return not_before(v, info, "issue_date", "Choose a date on or after the quote's date")


def shown_status(status: str, expiry_date: str) -> str:
    """A sent quote past its valid-until date is expired; worked out from today, never stored."""
    if status == "sent" and expiry_date < settings.today().isoformat():
        return "expired"
    return status


def _out(row) -> dict:
    out = dict(row._mapping)
    out["status"] = shown_status(out["status"], out["expiry_date"])
    return out


def _invoiced(column: str):
    """The first invoice made from the quote: its id or its number, as a column."""
    return (
        select(invoices_table.c[column])
        .where(invoices_table.c.quote_id == quotes.c.id)
        .order_by(invoices_table.c.id)
        .limit(1)
        .scalar_subquery()
        .label(f"invoice_{column}")
    )


def _get(conn: Connection, quote_id: int) -> dict:
    q = QUOTES.select(_invoiced("id"), _invoiced("number")).where(quotes.c.id == quote_id)
    row = conn.execute(q).first()
    if row is None:
        raise errors.not_found("quote")
    out = _out(row)
    out["lines"] = QUOTES.read_lines(conn, quote_id)
    return out


@router.get("")
def list_quotes():
    with db.engine().connect() as conn:
        rows = conn.execute(QUOTES.select().order_by(quotes.c.number.desc()))
        return [_out(r) for r in rows]


@router.post("", status_code=201)
def create_quote(body: QuoteIn, user: CurrentUser):
    with db.write() as conn:
        check_links(conn, body)
        new_id = QUOTES.insert(conn, user, body.header(), body.line_rows())
        return _get(conn, new_id)


@router.get("/{quote_id}")
def read_quote(quote_id: int):
    with db.engine().connect() as conn:
        return _get(conn, quote_id)


@router.put("/{quote_id}")
def update_quote(quote_id: int, body: QuoteIn, user: CurrentUser):
    with db.write() as conn:
        old = _get(conn, quote_id)
        require_status(old, {"draft"}, LOCKED)
        check_links(conn, body, old)
        QUOTES.save(conn, user, quote_id, body)
        return _get(conn, quote_id)


def _change(quote_id: int, user, allowed: set[str], message: str, status: str) -> dict:
    with db.write() as conn:
        require_status(_get(conn, quote_id), allowed, message)
        QUOTES.set_status(conn, user, quote_id, status=status)
        return _get(conn, quote_id)


@router.post("/{quote_id}/send")
def send_quote(quote_id: int, user: CurrentUser):
    return _change(quote_id, user, {"draft"}, SEND_DRAFTS_ONLY, "sent")


@router.post("/{quote_id}/accept")
def accept_quote(quote_id: int, user: CurrentUser):
    return _change(quote_id, user, {"sent", "expired"}, ACCEPT_SENT_ONLY, "accepted")


@router.post("/{quote_id}/decline")
def decline_quote(quote_id: int, user: CurrentUser):
    return _change(quote_id, user, {"draft", "sent", "expired"}, DECLINE_OPEN_ONLY, "declined")


def _customer(quote: dict) -> dict:
    return {
        "organization_id": quote["organization_id"],
        "contact_id": quote["contact_id"],
        "notes": quote["notes"],
        "issue_date": settings.today().isoformat(),
    }


@router.post("/{quote_id}/copy", status_code=201)
def copy_quote(quote_id: int, user: CurrentUser):
    """A new draft with the same customer, lines and notes, dated today."""
    with db.write() as conn:
        old = _get(conn, quote_id)
        header = {**_customer(old), "expiry_date": in_days(TERM_DAYS)}
        new_id = QUOTES.insert(conn, user, header, old["lines"])
        return _get(conn, new_id)


@router.post("/{quote_id}/invoice", status_code=201)
def invoice_quote(quote_id: int, user: CurrentUser):
    """A draft invoice from an accepted quote, linked to it."""
    with db.write() as conn:
        old = _get(conn, quote_id)
        require_status(old, {"accepted"}, INVOICE_ACCEPTED_ONLY)
        if old["invoice_id"] is not None:
            raise errors.ApiError(409, "wrong_status", ALREADY_INVOICED)
        header = {**_customer(old), "due_date": in_days(TERM_DAYS), "quote_id": quote_id}
        return invoices.create_draft(conn, user, header, old["lines"])


@router.delete("/{quote_id}", status_code=204)
def delete_quote(quote_id: int, user: CurrentUser):
    """An invoice made from it stays, without the link."""
    with db.write() as conn:
        _get(conn, quote_id)
        conn.execute(
            invoices_table.update()
            .where(invoices_table.c.quote_id == quote_id)
            .values(quote_id=None, **changed(user, settings.now()))
        )
        QUOTES.delete(conn, quote_id)
    return Response(status_code=204)
