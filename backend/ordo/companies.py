"""Companies: the businesses that use Ordo, their members, and the company of each request.

Every record belongs to one company, and every route keeps to the company of the person asking
(docs/specs/companies.md).
"""

from sqlalchemy import Column, ForeignKey, Integer, String, Table, Text, UniqueConstraint

from ordo.db import metadata

companies = Table(
    "companies",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String, nullable=False),
    Column("address", Text),
    Column("tax_office", String),
    Column("tax_number", String),
    Column("phone", String),
    Column("email", String),
    Column("website", String),
    # Set when the company's books are opened, so the opening at start never posts them twice.
    Column("books_opened_at", String),
    Column("created_at", String, nullable=False),
    Column("updated_at", String, nullable=False),
    Column("created_by", String, ForeignKey("users.id", ondelete="SET NULL")),
    Column("updated_by", String, ForeignKey("users.id", ondelete="SET NULL")),
)

# One row for each person, so one company per person. user_id is empty until they're claimed.
memberships = Table(
    "memberships",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("company_id", Integer, ForeignKey("companies.id"), nullable=False, index=True),
    Column("email_key", String, nullable=False),
    Column("user_id", String, ForeignKey("users.id", ondelete="SET NULL")),
    Column("created_at", String, nullable=False),
    Column("created_by", String, ForeignKey("users.id", ondelete="SET NULL")),
    UniqueConstraint("email_key", name="uq_memberships_email_key"),
    UniqueConstraint("user_id", name="uq_memberships_user_id"),
)


def company_column() -> Column:
    """The company a record belongs to."""
    return Column("company_id", Integer, ForeignKey(companies.c.id), nullable=False, index=True)
