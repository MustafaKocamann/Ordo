"""The schema as Ordo first runs on Postgres: people, the first-start marker and the CRM tables.

Revision ID: 0001
Revises:
Create Date: 2026-11-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Every table this creates, in the order it creates them.
TABLES = ("ordo_meta", "users", "organizations", "contacts", "deals", "activities")


def _record_columns() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("updated_at", sa.String(), nullable=False),
        sa.Column("created_by", sa.String(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("updated_by", sa.String(), sa.ForeignKey("users.id", ondelete="SET NULL")),
    ]


def _link(name: str, target: str) -> sa.Column:
    return sa.Column(name, sa.Integer(), sa.ForeignKey(target, ondelete="SET NULL"))


def upgrade() -> None:
    op.create_table(
        "ordo_meta",
        sa.Column("key", sa.String(), primary_key=True),
        sa.Column("value", sa.String(), nullable=False),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("name", sa.String()),
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("updated_at", sa.String(), nullable=False),
    )
    op.create_table(
        "organizations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("name_key", sa.String(), nullable=False, unique=True),
        sa.Column("website", sa.String()),
        sa.Column("industry", sa.String()),
        sa.Column("notes", sa.Text()),
        *_record_columns(),
    )
    op.create_table(
        "contacts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("email", sa.String()),
        sa.Column("email_key", sa.String(), unique=True),
        sa.Column("phone", sa.String()),
        sa.Column("job_title", sa.String()),
        _link("organization_id", "organizations.id"),
        sa.Column("status", sa.String(), nullable=False),
        *_record_columns(),
    )
    op.create_index("ix_contacts_organization_id", "contacts", ["organization_id"])
    op.create_table(
        "deals",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        _link("organization_id", "organizations.id"),
        _link("contact_id", "contacts.id"),
        sa.Column("stage", sa.String(), nullable=False),
        sa.Column("value_cents", sa.BigInteger(), nullable=False),
        sa.Column("probability", sa.Integer(), nullable=False),
        sa.Column("close_date", sa.String(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        *_record_columns(),
    )
    op.create_index("ix_deals_organization_id", "deals", ["organization_id"])
    op.create_index("ix_deals_contact_id", "deals", ["contact_id"])
    op.create_index("ix_deals_stage_position", "deals", ["stage", "position"])
    op.create_table(
        "activities",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("happened_at", sa.String(), nullable=False),
        _link("contact_id", "contacts.id"),
        _link("deal_id", "deals.id"),
        sa.Column("contact_deleted", sa.Integer(), nullable=False),
        sa.Column("deal_deleted", sa.Integer(), nullable=False),
        sa.Column("from_stage", sa.String()),
        sa.Column("to_stage", sa.String()),
        sa.Column("follow_up_date", sa.String()),
        sa.Column("follow_up_done", sa.Integer(), nullable=False),
        *_record_columns(),
    )
    op.create_index("ix_activities_happened_at", "activities", ["happened_at"])
    op.create_index("ix_activities_contact_id", "activities", ["contact_id"])
    op.create_index("ix_activities_deal_id", "activities", ["deal_id"])
    op.create_index("ix_activities_follow_up_date", "activities", ["follow_up_date"])
    _close_the_data_api()


def _close_the_data_api() -> None:
    """Keep the tables away from Supabase's Data API, on Postgres only.

    Supabase serves the public schema at /rest/v1 to anyone with the publishable key, which is
    public, and grants its anon and authenticated roles every right on new tables. Row level
    security with no policies refuses those roles, and the revokes take their rights away, now
    and on tables made later. Ordo connects as the tables' owner, which neither of them limits.
    """
    context = op.get_context()
    if context.dialect.name != "postgresql":
        return
    for table in (*TABLES, context.version_table):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    # Only where Supabase's two roles exist: a plain Postgres has neither, and naming a missing
    # role is an error.
    revokes = "\n".join(
        f"    REVOKE ALL ON ALL {kind} IN SCHEMA public FROM anon, authenticated;\n"
        f"    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON {kind} FROM anon, authenticated;"
        for kind in ("TABLES", "SEQUENCES")
    )
    op.execute(
        "DO $$\nBEGIN\n"
        "  IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon', 'authenticated')) = 2 THEN\n"
        f"{revokes}\n"
        "  END IF;\nEND\n$$"
    )


def downgrade() -> None:
    for table in reversed(TABLES):
        op.drop_table(table)
