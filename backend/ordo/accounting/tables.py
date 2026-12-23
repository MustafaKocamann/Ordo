"""The journal's two tables."""

from sqlalchemy import BigInteger, Column, ForeignKey, Index, Integer, String, Table

from ordo.companies import company_column
from ordo.db import metadata

journal_entries = Table(
    "journal_entries",
    metadata,
    Column("id", Integer, primary_key=True),
    company_column(),
    Column("entry_date", String, nullable=False, index=True),
    Column("event", String, nullable=False),
    Column("source_kind", String, nullable=False),
    # No foreign key: the invoice or bill may be deleted, and its entries stay.
    Column("source_id", Integer, nullable=False),
    Column("source_label", String, nullable=False),
    Column("reverses_id", Integer, ForeignKey("journal_entries.id"), unique=True),
    Column("created_at", String, nullable=False),
    Column("created_by", String, ForeignKey("users.id", ondelete="SET NULL")),
    Index("ix_journal_entries_source", "source_kind", "source_id"),
)

journal_lines = Table(
    "journal_lines",
    metadata,
    Column("id", Integer, primary_key=True),
    Column(
        "entry_id",
        Integer,
        ForeignKey("journal_entries.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    ),
    Column("account", String, nullable=False, index=True),
    Column("debit_cents", BigInteger, nullable=False),
    Column("credit_cents", BigInteger, nullable=False),
)
