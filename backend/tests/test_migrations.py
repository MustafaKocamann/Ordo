import io
import tempfile
import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import BigInteger, inspect, text
from sqlalchemy.exc import IntegrityError

from ordo import db

# Put the CRM, billing and accounting tables on db.metadata.
from ordo.accounting import tables as accounting_tables  # noqa: F401
from ordo.billing import tables as billing_tables  # noqa: F401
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


def test_the_billing_migration_keeps_the_data_already_there():
    """Success criterion 7 of the billing change: 0003 on a database with records loses none."""
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    eng = db.make_engine(f"sqlite:///{path}")
    config = Config()
    config.set_main_option("script_location", str(db.MIGRATIONS))
    stamp = "'2026-11-18T10:00:00'"
    try:
        with eng.connect() as conn, conn.begin():
            config.attributes["connection"] = conn
            command.upgrade(config, "0002")
            conn.execute(
                text(
                    "INSERT INTO organizations (name, name_key, created_at, updated_at) "
                    f"VALUES ('Acme', 'acme', {stamp}, {stamp})"
                )
            )
            conn.execute(
                text(
                    "INSERT INTO products (name, name_key, unit_price_cents, archived, "
                    f"created_at, updated_at) VALUES ('Bolt', 'bolt', 150, 0, {stamp}, {stamp})"
                )
            )
        with eng.connect() as conn, conn.begin():
            config.attributes["connection"] = conn
            command.upgrade(config, "head")
        with eng.connect() as conn:
            assert conn.execute(text("SELECT name FROM organizations")).scalars().all() == ["Acme"]
            assert conn.execute(text("SELECT unit_price_cents FROM products")).scalar_one() == 150
            assert conn.execute(text("SELECT count(*) FROM quotes")).scalar_one() == 0
            assert compare_metadata(MigrationContext.configure(conn), db.metadata) == []
    finally:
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


def test_the_accounting_migration_keeps_the_billing_records():
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    eng = db.make_engine(f"sqlite:///{path}")
    config = Config()
    config.set_main_option("script_location", str(db.MIGRATIONS))
    stamp = "'2026-12-01T10:00:00'"
    try:
        with eng.connect() as conn, conn.begin():
            config.attributes["connection"] = conn
            command.upgrade(config, "0003")
            conn.execute(
                text(
                    "INSERT INTO bills (number, number_key, supplier, category, amount_cents, "
                    "bill_date, due_date, created_at, updated_at) VALUES ('B-1', 'b-1', 'Acme', "
                    f"'rent', 120000, '2026-12-01', '2026-12-31', {stamp}, {stamp})"
                )
            )
        with eng.connect() as conn, conn.begin():
            config.attributes["connection"] = conn
            command.upgrade(config, "head")
        with eng.connect() as conn:
            assert conn.execute(text("SELECT amount_cents FROM bills")).scalar_one() == 120000
            assert conn.execute(text("SELECT count(*) FROM journal_entries")).scalar_one() == 0
            assert compare_metadata(MigrationContext.configure(conn), db.metadata) == []
    finally:
        eng.dispose()
        for suffix in ("", "-wal", "-shm"):
            Path(str(path) + suffix).unlink(missing_ok=True)


# --- 0005: companies

AT = "'2026-12-01T10:00:00'"
# One row of every table at 0004, linked to each other, as the team's database holds them.
ROWS_AT_0004 = [
    (
        "INSERT INTO users (id, email, name, created_at, updated_at) VALUES "
        f"('u-old', 'Ayse@Example.test', NULL, {AT}, '2026-11-01T10:00:00'), "
        f"('u-new', ' ayse@example.test', 'Ayşe', {AT}, '2026-12-01T10:00:00'), "
        f"('u-sam', 'sam@example.test', NULL, {AT}, {AT})"
    ),
    (
        "INSERT INTO ordo_meta (key, value) VALUES ('initialized_at', '2026-11-01T09:00:00'), "
        "('books_opened_at', '2026-12-20T10:00:00')"
    ),
    (
        "INSERT INTO organizations (id, name, name_key, created_at, updated_at, created_by) "
        f"VALUES (1, 'Acme', 'acme', {AT}, {AT}, 'u-new')"
    ),
    (
        "INSERT INTO contacts (id, name, email, email_key, organization_id, status, created_at, "
        f"updated_at) VALUES (1, 'Dana', 'dana@acme.test', 'dana@acme.test', 1, 'lead', {AT}, {AT})"
    ),
    (
        "INSERT INTO deals (id, name, organization_id, contact_id, stage, value_cents, probability, "
        f"close_date, position, created_at, updated_at) VALUES (1, 'Shelving', 1, 1, 'new', 500000, "
        f"10, '2027-01-01', 0, {AT}, {AT})"
    ),
    (
        "INSERT INTO products (id, name, name_key, unit_price_cents, archived, created_at, "
        f"updated_at) VALUES (1, 'Bolt', 'bolt', 150, 0, {AT}, {AT})"
    ),
    (
        "INSERT INTO activities (id, kind, description, happened_at, contact_id, deal_id, "
        "contact_deleted, deal_deleted, follow_up_done, created_at, updated_at) VALUES "
        f"(1, 'call', 'Called', '2026-12-01T10:00:00', 1, 1, 0, 0, 0, {AT}, {AT})"
    ),
    (
        "INSERT INTO quotes (id, number, organization_id, contact_id, issue_date, expiry_date, "
        f"status, created_at, updated_at) VALUES (1, 1, 1, 1, '2026-12-01', '2026-12-31', "
        f"'accepted', {AT}, {AT})"
    ),
    (
        "INSERT INTO quote_lines (id, quote_id, position, product_id, description, quantity, "
        "unit_price_cents) VALUES (1, 1, 0, 1, 'Bolt', 4, 150)"
    ),
    (
        "INSERT INTO invoices (id, number, organization_id, contact_id, issue_date, due_date, "
        f"status, quote_id, created_at, updated_at) VALUES (1, 1, 1, 1, '2026-12-02', "
        f"'2027-01-01', 'sent', 1, {AT}, {AT})"
    ),
    (
        "INSERT INTO invoice_lines (id, invoice_id, position, product_id, description, quantity, "
        "unit_price_cents) VALUES (1, 1, 0, 1, 'Bolt', 4, 150)"
    ),
    (
        "INSERT INTO bills (id, number, number_key, supplier, category, amount_cents, bill_date, "
        f"due_date, created_at, updated_at) VALUES (1, 'B-1', 'b-1', 'Rentco', 'rent', 120000, "
        f"'2026-12-01', '2026-12-31', {AT}, {AT})"
    ),
    (
        "INSERT INTO journal_entries (id, entry_date, event, source_kind, source_id, source_label, "
        f"created_at) VALUES (1, '2026-12-02', 'invoice_issued', 'invoice', 1, 'INV-0001', {AT})"
    ),
    (
        "INSERT INTO journal_lines (id, entry_id, account, debit_cents, credit_cents) VALUES "
        "(1, 1, 'receivable', 600, 0), (2, 1, 'revenue', 0, 600)"
    ),
]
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
# Each link and line as it was before, which the migration must keep.
LINKS = {
    "SELECT organization_id FROM contacts": [1],
    "SELECT organization_id || '/' || contact_id FROM deals": ["1/1"],
    "SELECT contact_id || '/' || deal_id FROM activities": ["1/1"],
    "SELECT organization_id || '/' || contact_id FROM quotes": ["1/1"],
    "SELECT quote_id || '/' || product_id FROM quote_lines": ["1/1"],
    "SELECT quote_id || '/' || organization_id FROM invoices": ["1/1"],
    "SELECT invoice_id || '/' || product_id FROM invoice_lines": ["1/1"],
    "SELECT entry_id FROM journal_lines ORDER BY id": [1, 1],
}


@pytest.fixture
def at_0004():
    """A temp SQLite file at 0004, and a function that runs one Alembic command on it.

    Each command runs with foreign keys off, as Postgres leaves links alone on a column change:
    SQLite's batch remakes a table, and dropping the old one with them on would empty its links.
    """
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    eng = db.make_engine(f"sqlite:///{path}")
    config = Config()
    config.set_main_option("script_location", str(db.MIGRATIONS))

    def run(step, revision: str) -> None:
        with eng.connect() as conn:
            # Before SQLAlchemy begins: inside a transaction SQLite ignores this PRAGMA.
            dbapi = conn.connection.dbapi_connection
            assert dbapi is not None
            dbapi.execute("PRAGMA foreign_keys = OFF")
            with conn.begin():
                config.attributes["connection"] = conn
                step(config, revision)

    run(command.upgrade, "0004")
    yield eng, run
    eng.dispose()
    for suffix in ("", "-wal", "-shm"):
        Path(str(path) + suffix).unlink(missing_ok=True)


def _fill(eng, statements: list[str]) -> None:
    with eng.connect() as conn, conn.begin():
        for statement in statements:
            conn.execute(text(statement))


def _all(conn, query: str) -> list:
    return conn.execute(text(query)).scalars().all()


def test_the_companies_migration_puts_every_row_in_company_1_with_its_links(at_0004):
    eng, run = at_0004
    _fill(eng, ROWS_AT_0004)
    run(command.upgrade, "head")
    with eng.connect() as conn:
        assert conn.execute(text("SELECT id, name, books_opened_at FROM companies")).all() == [
            (1, "Ordo", "2026-12-20T10:00:00")
        ]
        for table in RECORDS:
            assert _all(conn, f"SELECT DISTINCT company_id FROM {table}") == [1], table
        for query, expected in LINKS.items():
            assert _all(conn, query) == expected, query
        members = conn.execute(
            text("SELECT email_key, user_id FROM memberships ORDER BY email_key")
        ).all()
        assert members == [("ayse@example.test", "u-new"), ("sam@example.test", "u-sam")]
        assert _all(conn, "SELECT key FROM ordo_meta") == ["initialized_at"]
        assert compare_metadata(MigrationContext.configure(conn), db.metadata) == []


def test_after_the_companies_migration_names_are_unique_within_a_company_only(at_0004):
    eng, run = at_0004
    _fill(eng, ROWS_AT_0004)
    run(command.upgrade, "head")
    _fill(
        eng,
        [
            f"INSERT INTO companies (id, name, created_at, updated_at) VALUES (2, 'B', {AT}, {AT})",
            (
                "INSERT INTO organizations (company_id, name, name_key, created_at, updated_at) "
                f"VALUES (2, 'Acme', 'acme', {AT}, {AT})"
            ),
        ],
    )
    with pytest.raises(IntegrityError):
        _fill(
            eng,
            [
                (
                    "INSERT INTO organizations (company_id, name, name_key, created_at, updated_at) "
                    f"VALUES (2, 'ACME', 'acme', {AT}, {AT})"
                )
            ],
        )


def test_the_companies_migration_on_an_empty_database_makes_no_company(at_0004):
    eng, run = at_0004
    run(command.upgrade, "head")
    with eng.connect() as conn:
        assert _all(conn, "SELECT count(*) FROM companies") == [0]
        assert _all(conn, "SELECT count(*) FROM memberships") == [0]


def test_the_companies_migration_goes_down_and_up_again_keeping_the_rows(at_0004):
    eng, run = at_0004
    _fill(eng, ROWS_AT_0004)
    run(command.upgrade, "head")
    run(command.downgrade, "0004")
    with eng.connect() as conn:
        tables = set(inspect(conn).get_table_names())
        assert {"companies", "memberships"} & tables == set()
        columns = {c["name"] for c in inspect(conn).get_columns("organizations")}
        assert "company_id" not in columns
        assert _all(conn, "SELECT value FROM ordo_meta WHERE key = 'books_opened_at'") == [
            "2026-12-20T10:00:00"
        ]
        for query, expected in LINKS.items():
            assert _all(conn, query) == expected, query
        uniques = inspect(conn).get_unique_constraints("organizations")
        assert [u["column_names"] for u in uniques] == [["name_key"]]
    run(command.upgrade, "head")
    with eng.connect() as conn:
        assert _all(conn, "SELECT DISTINCT company_id FROM deals") == [1]
        assert compare_metadata(MigrationContext.configure(conn), db.metadata) == []


def test_the_companies_migration_refuses_to_go_down_with_two_companies(at_0004):
    eng, run = at_0004
    _fill(eng, ROWS_AT_0004)
    run(command.upgrade, "head")
    _fill(
        eng,
        [f"INSERT INTO companies (id, name, created_at, updated_at) VALUES (2, 'B', {AT}, {AT})"],
    )
    with pytest.raises(RuntimeError, match="holds 2 companies"):
        run(command.downgrade, "0004")
    with eng.connect() as conn:
        assert _all(conn, "SELECT count(*) FROM companies") == [2]


def test_on_postgres_the_companies_migration_names_its_rules_and_closes_its_tables():
    sql = postgres_sql()
    for rule in (
        "uq_organizations_company_name_key",
        "uq_contacts_company_email_key",
        "uq_products_company_name_key",
        "uq_quotes_company_number",
        "uq_invoices_company_number",
        "uq_bills_company_number_key",
    ):
        assert f"ADD CONSTRAINT {rule} UNIQUE" in sql
    for old in ("organizations_name_key_key", "quotes_number_key", "bills_number_key_key"):
        assert f"DROP CONSTRAINT {old}" in sql
    assert "WHERE EXISTS (SELECT 1 FROM users) OR EXISTS (SELECT 1 FROM organizations)" in sql
