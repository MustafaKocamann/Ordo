"""Billing: quotes and invoices with their lines, and bills.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-18
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Every table this creates, in the order it creates them.
TABLES = ("quotes", "quote_lines", "invoices", "invoice_lines", "bills")


def _record_columns() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("updated_at", sa.String(), nullable=False),
        sa.Column("created_by", sa.String(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("updated_by", sa.String(), sa.ForeignKey("users.id", ondelete="SET NULL")),
    ]


def _link(name: str, target: str) -> sa.Column:
    return sa.Column(name, sa.Integer(), sa.ForeignKey(target, ondelete="SET NULL"))


def _document(name: str, *columns: sa.Column) -> None:
    op.create_table(
        name,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("number", sa.Integer(), nullable=False, unique=True),
        _link("organization_id", "organizations.id"),
        _link("contact_id", "contacts.id"),
        sa.Column("issue_date", sa.String(), nullable=False),
        *columns,
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("notes", sa.Text()),
        *_record_columns(),
    )
    op.create_index(f"ix_{name}_organization_id", name, ["organization_id"])
    op.create_index(f"ix_{name}_contact_id", name, ["contact_id"])


def _lines(name: str, parent: str) -> None:
    op.create_table(
        name,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            f"{parent}_id",
            sa.Integer(),
            sa.ForeignKey(f"{parent}s.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        _link("product_id", "products.id"),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price_cents", sa.BigInteger(), nullable=False),
    )
    op.create_index(f"ix_{name}_{parent}_id", name, [f"{parent}_id"])


def upgrade() -> None:
    _document("quotes", sa.Column("expiry_date", sa.String(), nullable=False))
    _lines("quote_lines", "quote")
    _document(
        "invoices",
        sa.Column("due_date", sa.String(), nullable=False),
        sa.Column("paid_on", sa.String()),
        _link("quote_id", "quotes.id"),
    )
    op.create_index("ix_invoices_quote_id", "invoices", ["quote_id"])
    _lines("invoice_lines", "invoice")
    op.create_table(
        "bills",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("number", sa.String(), nullable=False),
        sa.Column("number_key", sa.String(), nullable=False, unique=True),
        sa.Column("supplier", sa.String(), nullable=False),
        sa.Column("category", sa.String(), nullable=False),
        sa.Column("amount_cents", sa.BigInteger(), nullable=False),
        sa.Column("bill_date", sa.String(), nullable=False),
        sa.Column("due_date", sa.String(), nullable=False),
        sa.Column("paid_on", sa.String()),
        sa.Column("notes", sa.Text()),
        *_record_columns(),
    )
    op.create_index("ix_bills_due_date", "bills", ["due_date"])
    # Closed to Supabase's Data API like every table. The anon and authenticated roles get no
    # rights on them: 0001 took them away for tables made later, too.
    if op.get_context().dialect.name == "postgresql":
        for table in TABLES:
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    for table in reversed(TABLES):
        op.drop_table(table)
