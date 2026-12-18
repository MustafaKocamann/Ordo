import io
import tempfile
import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import BigInteger, inspect

from ordo import db

# Puts the CRM tables on db.metadata.
from ordo.crm import tables  # noqa: F401


@pytest.fixture
def migrated():
    """A temp SQLite file with every migration run on it."""
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    eng = db.make_engine(f"sqlite:///{path}")
    with eng.connect() as conn, conn.begin():
        db.migrate(conn)
    yield eng
    eng.dispose()
    for suffix in ("", "-wal", "-shm"):
        Path(str(path) + suffix).unlink(missing_ok=True)


def test_the_migrations_end_with_exactly_the_schema_in_metadata(migrated):
    with migrated.connect() as conn:
        assert compare_metadata(MigrationContext.configure(conn), db.metadata) == []
        names = set(inspect(conn).get_table_names())
    assert names == set(db.metadata.tables) | {"alembic_version"}


def test_deal_values_are_bigint_after_the_migrations(migrated):
    with migrated.connect() as conn:
        columns = {c["name"]: c["type"] for c in inspect(conn).get_columns("deals")}
    assert isinstance(columns["value_cents"], BigInteger)


def test_unit_prices_are_bigint_after_the_migrations(migrated):
    with migrated.connect() as conn:
        columns = {c["name"]: c["type"] for c in inspect(conn).get_columns("products")}
    assert isinstance(columns["unit_price_cents"], BigInteger)


def test_running_the_migrations_again_changes_nothing(migrated):
    with migrated.connect() as conn, conn.begin():
        db.migrate(conn)
    with migrated.connect() as conn:
        assert compare_metadata(MigrationContext.configure(conn), db.metadata) == []


def postgres_sql() -> str:
    """The statements the migrations would run on Postgres, from Alembic's offline (--sql) mode."""
    out = io.StringIO()
    config = Config(output_buffer=out)
    config.set_main_option("script_location", str(db.MIGRATIONS))
    command.upgrade(config, "head", sql=True)
    return out.getvalue()


ROLES_GUARD = (
    "IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon', 'authenticated')) = 2 THEN"
)


def test_on_postgres_every_table_is_closed_to_supabases_data_api():
    """Supabase serves the public schema to anyone with the publishable key, unless row level
    security is on and the anon and authenticated roles hold no rights."""
    sql = postgres_sql()
    for table in [*db.metadata.tables, "alembic_version"]:
        created = sql.index(f"CREATE TABLE {table} ")
        assert sql.index(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;") > created
    # The revokes run only where Supabase's two roles exist; a plain Postgres has neither, and
    # naming a missing role is an error. Row level security above doesn't depend on them.
    block = sql[sql.index("DO $$") : sql.index("END IF;")]
    assert ROLES_GUARD in block
    for kind in ("TABLES", "SEQUENCES"):
        revoke = f"REVOKE ALL ON ALL {kind} IN SCHEMA public FROM anon, authenticated;"
        default = f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON {kind} FROM anon, authenticated;"
        for statement in (revoke, default):
            assert block.index(statement) > block.index(ROLES_GUARD)
            assert sql.count(statement) == 1
