"""Companies: every record belongs to one, and the unique rules hold within a company.

A database that holds people or records puts them all in company 1, "Ordo", with everyone in
`users` as its member. An empty one gets no company: its first start makes the sample one.

Every statement that reads data is written in SQL, so it works offline (`--sql`) too.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

from ordo import settings

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The tables whose rows belong to a company. Lines are reached through their document or entry.
RECORDS = (
    "organizations",
    "contacts",
    "deals",
    "products",
    "activities",
    "quotes",
    "invoices",
    "bills",
    "journal_entries",
)
# Each unique rule that was Ordo-wide, by its Postgres name, and its columns.
UNIQUES = {
    "organizations": (
        "organizations_name_key_key",
        "uq_organizations_company_name_key",
        "name_key",
    ),
    "contacts": ("contacts_email_key_key", "uq_contacts_company_email_key", "email_key"),
    "products": ("products_name_key_key", "uq_products_company_name_key", "name_key"),
    "quotes": ("quotes_number_key", "uq_quotes_company_number", "number"),
    "invoices": ("invoices_number_key", "uq_invoices_company_number", "number"),
    "bills": ("bills_number_key_key", "uq_bills_company_number_key", "number_key"),
}
# SQLite's unique rules have no names; reflected with this, they get Postgres's.
NAMING = {"uq": "%(table_name)s_%(column_0_name)s_key"}
FIRST = 1


def _stamps() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("updated_at", sa.String(), nullable=False),
        sa.Column("created_by", sa.String(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("updated_by", sa.String(), sa.ForeignKey("users.id", ondelete="SET NULL")),
    ]


def _make_tables() -> None:
    op.create_table(
        "companies",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("address", sa.Text()),
        sa.Column("tax_office", sa.String()),
        sa.Column("tax_number", sa.String()),
        sa.Column("phone", sa.String()),
        sa.Column("email", sa.String()),
        sa.Column("website", sa.String()),
        sa.Column("books_opened_at", sa.String()),
        *_stamps(),
    )
    op.create_table(
        "memberships",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("company_id", sa.Integer(), sa.ForeignKey("companies.id"), nullable=False),
        sa.Column("email_key", sa.String(), nullable=False),
        sa.Column("user_id", sa.String(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("created_by", sa.String(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.UniqueConstraint("email_key", name="uq_memberships_email_key"),
        sa.UniqueConstraint("user_id", name="uq_memberships_user_id"),
    )
    op.create_index("ix_memberships_company_id", "memberships", ["company_id"])
    # Closed to Supabase's Data API like every table, as in 0002 to 0004. 0001 took the roles'
    # rights away for tables made later too, so there's no revoke here.
    if op.get_context().dialect.name == "postgresql":
        for table in ("companies", "memberships"):
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def _first_company() -> None:
    """Company 1 and its members, only when the database already holds people or records."""
    now = settings.now().isoformat()
    held = " OR ".join(f"EXISTS (SELECT 1 FROM {t})" for t in ("users", *RECORDS))
    op.execute(
        "INSERT INTO companies (id, name, books_opened_at, created_at, updated_at) "
        f"SELECT {FIRST}, 'Ordo', "
        "(SELECT value FROM ordo_meta WHERE key = 'books_opened_at'), "
        f"'{now}', '{now}' WHERE {held}"
    )
    # One membership per email, however its capitals: someone deleted and added again in
    # Supabase has two users rows. The one changed last gets it.
    op.execute(
        "INSERT INTO memberships (company_id, email_key, user_id, created_at) "
        f"SELECT {FIRST}, keys.email_key, "
        "(SELECT u.id FROM users u WHERE lower(trim(u.email)) = keys.email_key "
        "ORDER BY u.updated_at DESC, u.id DESC LIMIT 1), "
        f"'{now}' "
        "FROM (SELECT DISTINCT lower(trim(email)) AS email_key FROM users) keys "
        f"WHERE EXISTS (SELECT 1 FROM companies WHERE id = {FIRST})"
    )
    op.execute("DELETE FROM ordo_meta WHERE key = 'books_opened_at'")
    if op.get_context().dialect.name == "postgresql":
        op.execute(
            "SELECT setval(pg_get_serial_sequence('companies', 'id'), "
            "(SELECT max(id) FROM companies)) WHERE EXISTS (SELECT 1 FROM companies)"
        )


def _give_each_record_its_company(table: str) -> None:
    with op.batch_alter_table(table) as batch:
        batch.add_column(sa.Column("company_id", sa.Integer()))
    op.execute(f"UPDATE {table} SET company_id = {FIRST}")
    with op.batch_alter_table(table, naming_convention=NAMING) as batch:
        batch.alter_column("company_id", existing_type=sa.Integer(), nullable=False)
        batch.create_foreign_key(f"{table}_company_id_fkey", "companies", ["company_id"], ["id"])
        batch.create_index(f"ix_{table}_company_id", ["company_id"])
        if table in UNIQUES:
            old, new, column = UNIQUES[table]
            batch.drop_constraint(old, type_="unique")
            batch.create_unique_constraint(new, ["company_id", column])
        if table == "deals":
            batch.drop_index("ix_deals_stage_position")
            batch.create_index(
                "ix_deals_company_stage_position", ["company_id", "stage", "position"]
            )


def upgrade() -> None:
    _make_tables()
    _first_company()
    for table in RECORDS:
        _give_each_record_its_company(table)


def _refuse_more_than_one_company() -> None:
    if context.is_offline_mode():
        return
    count = op.get_bind().execute(sa.text("SELECT count(*) FROM companies")).scalar_one()
    if count > 1:
        raise RuntimeError(
            f"Can't undo companies: the database holds {count} companies, and the unique rules "
            "from before them can't hold across companies."
        )


def downgrade() -> None:
    _refuse_more_than_one_company()
    for table in reversed(RECORDS):
        with op.batch_alter_table(table, naming_convention=NAMING) as batch:
            if table == "deals":
                batch.drop_index("ix_deals_company_stage_position")
                batch.create_index("ix_deals_stage_position", ["stage", "position"])
            if table in UNIQUES:
                old, new, column = UNIQUES[table]
                batch.drop_constraint(new, type_="unique")
                batch.create_unique_constraint(old, [column])
            batch.drop_index(f"ix_{table}_company_id")
            batch.drop_constraint(f"{table}_company_id_fkey", type_="foreignkey")
            batch.drop_column("company_id")
    op.execute(
        "INSERT INTO ordo_meta (key, value) SELECT 'books_opened_at', books_opened_at "
        f"FROM companies WHERE id = {FIRST} AND books_opened_at IS NOT NULL"
    )
    op.drop_index("ix_memberships_company_id", "memberships")
    op.drop_table("memberships")
    op.drop_table("companies")
