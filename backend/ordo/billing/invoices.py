"""Invoices: what we bill an organization, their statuses and routes."""

from collections.abc import Callable

from fastapi import APIRouter, Response
from pydantic import ValidationInfo, field_validator
from sqlalchemy import Connection
from sqlalchemy.orm import aliased

from ordo import db, errors, settings
from ordo.accounting import journal
from ordo.auth import CurrentUser, User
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
from ordo.billing.tables import invoice_lines, invoices, quotes
from ordo.errors import Text

router = APIRouter(prefix="/invoices")
INVOICES = Kind(invoices, invoice_lines, "invoice")

PAY_SENT_ONLY = "Only a sent invoice can be marked as paid."
UNPAY_PAID_ONLY = "Only a paid invoice can be marked as unpaid."


class InvoiceIn(DocumentIn):
    due_date: Text = None

    @field_validator("due_date")
    @classmethod
    def _due(cls, v, info: ValidationInfo):
        v = iso_date(v, "Choose a due date")
        return not_before(v, info, "issue_date", "Choose a due date on or after the invoice's date")


def shown_status(status: str, due_date: str) -> str:
    """A sent invoice past its due date is overdue; worked out from today, never stored."""
    if status == "sent" and due_date < settings.today().isoformat():
        return "overdue"
    return status


def _select():
    source = aliased(quotes)
    return (
        INVOICES.select(source.c.number.label("quote_number"))
        .outerjoin(source, invoices.c.quote_id == source.c.id)
        .order_by(invoices.c.number.desc())
    )


def _out(row) -> dict:
    out = dict(row._mapping)
    out["status"] = shown_status(out["status"], out["due_date"])
    return out


def _get(conn: Connection, invoice_id: int) -> dict:
    row = conn.execute(_select().where(invoices.c.id == invoice_id)).first()
    if row is None:
        raise errors.not_found("invoice")
    out = _out(row)
    out["lines"] = INVOICES.read_lines(conn, invoice_id)
    return out


def create_draft(conn: Connection, user: User, header: dict, lines: list[dict]) -> dict:
    """A new draft invoice; a quote's Create invoice uses it too."""
    return _get(conn, INVOICES.insert(conn, user, header, lines))


@router.get("")
def list_invoices():
    with db.engine().connect() as conn:
        return [_out(r) for r in conn.execute(_select())]


@router.post("", status_code=201)
def create_invoice(body: InvoiceIn, user: CurrentUser):
    with db.write() as conn:
        check_links(conn, body)
        return create_draft(conn, user, body.header(), body.line_rows())


@router.get("/{invoice_id}")
def read_invoice(invoice_id: int):
    with db.engine().connect() as conn:
        return _get(conn, invoice_id)


@router.put("/{invoice_id}")
def update_invoice(invoice_id: int, body: InvoiceIn, user: CurrentUser):
    with db.write() as conn:
        old = _get(conn, invoice_id)
        require_status(old, {"draft"}, LOCKED)
        check_links(conn, body, old)
        INVOICES.save(conn, user, invoice_id, body)
        return _get(conn, invoice_id)


JournalAction = Callable[[Connection, dict, str | None], None]


def _change(
    invoice_id: int, user: User, allowed: set[str], message: str, entry: JournalAction, **values
) -> dict:
    """Change the status, and write the change's entry in the same transaction."""
    with db.write() as conn:
        require_status(_get(conn, invoice_id), allowed, message)
        INVOICES.set_status(conn, user, invoice_id, **values)
        invoice = _get(conn, invoice_id)
        entry(conn, invoice, user.id)
        return invoice


@router.post("/{invoice_id}/send")
def send_invoice(invoice_id: int, user: CurrentUser):
    return _change(
        invoice_id, user, {"draft"}, SEND_DRAFTS_ONLY, journal.invoice_issued, status="sent"
    )


@router.post("/{invoice_id}/pay")
def pay_invoice(invoice_id: int, user: CurrentUser):
    today = settings.today().isoformat()
    return _change(
        invoice_id,
        user,
        {"sent", "overdue"},
        PAY_SENT_ONLY,
        journal.invoice_paid,
        status="paid",
        paid_on=today,
    )


@router.post("/{invoice_id}/unpay")
def unpay_invoice(invoice_id: int, user: CurrentUser):
    return _change(
        invoice_id,
        user,
        {"paid"},
        UNPAY_PAID_ONLY,
        journal.invoice_unpaid,
        status="sent",
        paid_on=None,
    )


@router.post("/{invoice_id}/copy", status_code=201)
def copy_invoice(invoice_id: int, user: CurrentUser):
    """A new draft with the same customer, lines and notes, dated today, due in 30 days."""
    with db.write() as conn:
        old = _get(conn, invoice_id)
        header = {
            "organization_id": old["organization_id"],
            "contact_id": old["contact_id"],
            "notes": old["notes"],
            "issue_date": settings.today().isoformat(),
            "due_date": in_days(TERM_DAYS),
        }
        return create_draft(conn, user, header, old["lines"])


@router.delete("/{invoice_id}", status_code=204)
def delete_invoice(invoice_id: int, user: CurrentUser):
    with db.write() as conn:
        invoice = _get(conn, invoice_id)
        INVOICES.delete(conn, invoice_id)
        journal.invoice_deleted(conn, invoice, user.id)
    return Response(status_code=204)
