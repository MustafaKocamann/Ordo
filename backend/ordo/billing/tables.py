"""Every billing table, in one place."""

from sqlalchemy import BigInteger, Column, ForeignKey, Integer, String, Table, Text

from ordo.crm.tables import stamps
from ordo.db import metadata


def _document(name: str, *columns: Column) -> Table:
    """A quote or an invoice: Ordo's number, the customer, the dates and the status."""
    return Table(
        name,
        metadata,
        Column("id", Integer, primary_key=True),
        Column("number", Integer, nullable=False, unique=True),
        Column(
            "organization_id",
            Integer,
            ForeignKey("organizations.id", ondelete="SET NULL"),
            index=True,
        ),
        Column("contact_id", Integer, ForeignKey("contacts.id", ondelete="SET NULL"), index=True),
        Column("issue_date", String, nullable=False),
        *columns,
        Column("status", String, nullable=False),
        Column("notes", Text),
        *stamps(),
    )


def _lines(name: str, parent: str) -> Table:
    return Table(
        name,
        metadata,
        Column("id", Integer, primary_key=True),
        Column(
            f"{parent}_id",
            Integer,
            ForeignKey(f"{parent}s.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        Column("position", Integer, nullable=False),
        Column("product_id", Integer, ForeignKey("products.id", ondelete="SET NULL")),
        Column("description", Text, nullable=False),
        Column("quantity", Integer, nullable=False),
        # 64-bit, as deals.value_cents: the same $100 billion limit.
        Column("unit_price_cents", BigInteger, nullable=False),
    )


quotes = _document("quotes", Column("expiry_date", String, nullable=False))
quote_lines = _lines("quote_lines", "quote")

invoices = _document(
    "invoices",
    Column("due_date", String, nullable=False),
    Column("paid_on", String),
    Column("quote_id", Integer, ForeignKey("quotes.id", ondelete="SET NULL"), index=True),
)
invoice_lines = _lines("invoice_lines", "invoice")

bills = Table(
    "bills",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("number", String, nullable=False),
    Column("number_key", String, nullable=False, unique=True),
    Column("supplier", String, nullable=False),
    Column("category", String, nullable=False),
    Column("amount_cents", BigInteger, nullable=False),
    Column("bill_date", String, nullable=False),
    Column("due_date", String, nullable=False, index=True),
    Column("paid_on", String),
    Column("notes", Text),
    *stamps(),
)
