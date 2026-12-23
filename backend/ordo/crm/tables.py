"""Every CRM table, in one place."""

from sqlalchemy import (
    BigInteger,
    Column,
    ForeignKey,
    Index,
    Integer,
    Label,
    String,
    Table,
    Text,
    UniqueConstraint,
    func,
    select,
)

from ordo.companies import company_column
from ordo.db import metadata, users


def stamps():
    """When each record was added and last changed, and by whom (None for the sample data)."""
    return [
        Column("created_at", String, nullable=False),
        Column("updated_at", String, nullable=False),
        Column("created_by", String, ForeignKey("users.id", ondelete="SET NULL")),
        Column("updated_by", String, ForeignKey("users.id", ondelete="SET NULL")),
    ]


def author_name(table: Table) -> Label[str]:
    """Who added a record, as a column: their name, else their email, else null (sample data)."""
    author = (
        select(func.coalesce(users.c.name, users.c.email))
        .where(users.c.id == table.c.created_by)
        .scalar_subquery()
    )
    return author.label("created_by_name")


organizations = Table(
    "organizations",
    metadata,
    Column("id", Integer, primary_key=True),
    company_column(),
    Column("name", String, nullable=False),
    Column("name_key", String, nullable=False),
    Column("website", String),
    Column("industry", String),
    Column("notes", Text),
    *stamps(),
    UniqueConstraint("company_id", "name_key", name="uq_organizations_company_name_key"),
)

contacts = Table(
    "contacts",
    metadata,
    Column("id", Integer, primary_key=True),
    company_column(),
    Column("name", String, nullable=False),
    Column("email", String),
    Column("email_key", String),
    Column("phone", String),
    Column("job_title", String),
    Column(
        "organization_id", Integer, ForeignKey("organizations.id", ondelete="SET NULL"), index=True
    ),
    Column("status", String, nullable=False, default="lead"),
    *stamps(),
    UniqueConstraint("company_id", "email_key", name="uq_contacts_company_email_key"),
)

deals = Table(
    "deals",
    metadata,
    Column("id", Integer, primary_key=True),
    company_column(),
    Column("name", String, nullable=False),
    Column(
        "organization_id", Integer, ForeignKey("organizations.id", ondelete="SET NULL"), index=True
    ),
    Column("contact_id", Integer, ForeignKey("contacts.id", ondelete="SET NULL"), index=True),
    Column("stage", String, nullable=False),
    # 64-bit: Postgres's INTEGER stops at $21,474,836.47, and a deal can be $100 billion.
    Column("value_cents", BigInteger, nullable=False),
    Column("probability", Integer, nullable=False),
    Column("close_date", String, nullable=False),
    Column("position", Integer, nullable=False),
    *stamps(),
    Index("ix_deals_company_stage_position", "company_id", "stage", "position"),
)

products = Table(
    "products",
    metadata,
    Column("id", Integer, primary_key=True),
    company_column(),
    Column("name", String, nullable=False),
    Column("name_key", String, nullable=False),
    Column("description", Text),
    # 64-bit, as deals.value_cents: the same $100 billion limit.
    Column("unit_price_cents", BigInteger, nullable=False),
    Column("archived", Integer, nullable=False, default=0),
    *stamps(),
    UniqueConstraint("company_id", "name_key", name="uq_products_company_name_key"),
)

activities = Table(
    "activities",
    metadata,
    Column("id", Integer, primary_key=True),
    company_column(),
    Column("kind", String, nullable=False),
    Column("description", Text, nullable=False),
    Column("happened_at", String, nullable=False, index=True),
    Column("contact_id", Integer, ForeignKey("contacts.id", ondelete="SET NULL"), index=True),
    Column("deal_id", Integer, ForeignKey("deals.id", ondelete="SET NULL"), index=True),
    Column("contact_deleted", Integer, nullable=False, default=0),
    Column("deal_deleted", Integer, nullable=False, default=0),
    Column("from_stage", String),
    Column("to_stage", String),
    Column("follow_up_date", String, index=True),
    Column("follow_up_done", Integer, nullable=False, default=0),
    *stamps(),
)


def billing_documents() -> tuple[Table, Table]:
    """The quotes and invoices tables, which link to organizations and contacts."""
    # Imported here: billing imports the CRM, so a top-level import would go round in a circle.
    from ordo.billing.tables import invoices, quotes

    return quotes, invoices


def billing_lines() -> list[tuple[Table, Table, str]]:
    """Each lines table, with the document table it belongs to and its column for it."""
    from ordo.billing.tables import invoice_lines, invoices, quote_lines, quotes

    return [(quote_lines, quotes, "quote_id"), (invoice_lines, invoices, "invoice_id")]
