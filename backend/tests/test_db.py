import os
import sqlite3
import tempfile
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

# Loaded at collection: Alembic takes most of a second to import here, which would otherwise
# count against the first test that takes the Postgres path.
import alembic.command  # noqa: F401
import pytest
from sqlalchemy import Connection, Engine, event, func, insert, inspect, select, text

from ordo import db, seed
from ordo.companies import companies
from ordo.crm.tables import deals, organizations
from ordo.settings import UnsafeDatabase, WrongProject

CRM_TABLES = {"organizations", "contacts", "deals", "products", "activities"}
BILLING_TABLES = {"quotes", "quote_lines", "invoices", "invoice_lines", "bills"}
ACCOUNTING_TABLES = {"journal_entries", "journal_lines"}
POSTGRES_URL = "postgresql+psycopg://u:p@203.0.113.1:5432/x"
STAMP = "2026-11-18T09:00:00"
TIMES = {"created_at": STAMP, "updated_at": STAMP}


def fresh_path(folder: Path | None = None) -> Path:
    folder = folder or Path(tempfile.gettempdir())
    return folder / f"ordo-test-{uuid.uuid4().hex[:8]}.db"


def remove(path: Path) -> None:
    for suffix in ("", "-wal", "-shm"):
        Path(str(path) + suffix).unlink(missing_ok=True)


@pytest.fixture
def eng():
    """A fresh SQLite file with the schema in place."""
    path = fresh_path()
    e = db.make_engine(f"sqlite:///{path}")
    db.upgrade(e)
    yield e
    e.dispose()
    remove(path)


def tables(e) -> set[str]:
    with e.connect() as c:
        return set(inspect(c).get_table_names())


def count(e, table) -> int:
    with e.connect() as c:
        return c.execute(select(func.count()).select_from(table)).scalar_one()


def one_org(name: str = "Northgate Supply", org_id: int | None = None):
    """A build that writes one organization: enough for the tests that aren't about the seed."""

    def build(conn):
        conn.execute(
            insert(companies).values(id=1, name="Ordo", created_at=STAMP, updated_at=STAMP)
        )
        row = {
            "company_id": 1,
            "name": name,
            "name_key": name.lower(),
            "created_at": STAMP,
            "updated_at": STAMP,
        }
        conn.execute(insert(organizations), [row | ({"id": org_id} if org_id else {})])

    return build


def add_person(e, user_id: str = "u-ayse") -> None:
    with e.connect() as conn, conn.begin():
        conn.execute(
            insert(db.users).values(
                id=user_id,
                email="ayse@ordo.local",
                name="Ayşe Demir",
                created_at=STAMP,
                updated_at=STAMP,
            )
        )


def org_names(e) -> list[str]:
    with e.connect() as c:
        return list(c.execute(select(organizations.c.name).order_by(organizations.c.id)).scalars())


def test_upgrade_makes_every_table_on_sqlite(eng):
    assert (
        tables(eng)
        == set(db.metadata.tables)
        == CRM_TABLES
        | BILLING_TABLES
        | ACCOUNTING_TABLES
        | {"ordo_meta", "users", "companies", "memberships"}
    )


def _a_file_from_before_companies():
    """A SQLite file whose organizations table has no company_id, as local files had."""
    path = fresh_path()
    e = db.make_engine(f"sqlite:///{path}")
    with e.connect() as c, c.begin():
        c.execute(
            text(
                "CREATE TABLE organizations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, "
                "name_key TEXT NOT NULL UNIQUE, website TEXT, industry TEXT, notes TEXT, "
                "created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT, "
                "updated_by TEXT)"
            )
        )
        c.execute(
            text(
                "INSERT INTO organizations VALUES (1, 'Old', 'old', NULL, NULL, NULL, 'a', 'a', NULL, NULL)"
            )
        )
    return path, e


def test_a_local_file_from_before_companies_stops_the_start_with_its_message():
    path, e = _a_file_from_before_companies()
    try:
        with pytest.raises(db.OutOfDate, match="Run npm run seed:local to rebuild it"):
            db.upgrade(e)
        with e.connect() as c:
            assert c.execute(text("SELECT name FROM organizations")).scalars().all() == ["Old"]
    finally:
        e.dispose()
        remove(path)


def test_a_rebuild_remakes_a_local_file_from_before_companies():
    path, e = _a_file_from_before_companies()
    try:
        db.rebuild(e, one_org("New"))
        with e.connect() as c:
            columns = {column["name"] for column in inspect(c).get_columns("organizations")}
            names = c.execute(select(organizations.c.name)).scalars().all()
        assert "company_id" in columns
        assert names == ["New"]
    finally:
        e.dispose()
        remove(path)


def test_new_database_is_seeded_and_marked_once(eng):
    assert db.ensure_initialized(eng, seed.build) is True
    assert count(eng, deals) == 80
    with eng.connect() as c:
        assert db.is_initialized(c)
    assert db.ensure_initialized(eng, seed.build) is False
    assert count(eng, deals) == 80


def test_schema_changes_run_inside_the_transaction():
    path = fresh_path()
    e = db.make_engine(f"sqlite:///{path}")
    try:
        with e.connect() as conn:
            trans = conn.begin()
            db.metadata.create_all(conn)
            trans.rollback()
        assert tables(e) == set()
    finally:
        e.dispose()
        remove(path)


def test_first_start_that_fails_partway_leaves_nothing_and_next_start_completes(eng):
    def broken(conn):
        one_org("Half")(conn)
        raise RuntimeError("power cut")

    with pytest.raises(RuntimeError):
        db.ensure_initialized(eng, broken)
    assert count(eng, organizations) == 0
    with eng.connect() as c:
        assert not db.is_initialized(c)

    assert db.ensure_initialized(eng, one_org()) is True
    assert org_names(eng) == ["Northgate Supply"]


def test_rows_without_the_marker_are_cleared_and_the_first_start_runs_again_keeping_people(eng):
    with eng.connect() as conn, conn.begin():
        one_org("Junk")(conn)
    add_person(eng)
    assert db.ensure_initialized(eng, one_org()) is True
    assert org_names(eng) == ["Northgate Supply"]
    assert count(eng, db.users) == 1


def test_marked_database_is_left_alone_even_when_empty(eng):
    db.ensure_initialized(eng, one_org())
    with eng.connect() as conn, conn.begin():
        conn.execute(organizations.delete())
    assert db.ensure_initialized(eng, one_org()) is False
    assert count(eng, organizations) == 0


def test_two_starts_at_once_seed_only_once():
    path = fresh_path()
    engines = [db.make_engine(f"sqlite:///{path}"), db.make_engine(f"sqlite:///{path}")]
    try:
        db.upgrade(engines[0])
        # map() raises here any error a thread hit.
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda e: db.ensure_initialized(e, one_org()), engines))
        assert sorted(results) == [False, True]
        assert count(engines[0], organizations) == 1
    finally:
        for e in engines:
            e.dispose()
        remove(path)


def test_rebuild_replaces_the_records_and_keeps_people(eng):
    db.ensure_initialized(eng, one_org("Before"))
    add_person(eng)
    db.rebuild(eng, one_org("After"))
    assert org_names(eng) == ["After"]
    with eng.connect() as c:
        assert c.execute(select(db.users.c.name)).scalars().all() == ["Ayşe Demir"]
        assert db.is_initialized(c)


@pytest.fixture
def own_db(monkeypatch):
    """Point settings and db.engine() at a database in its own temp folder, so backups land there."""
    folder = Path(tempfile.gettempdir()) / f"ordo-test-dir-{uuid.uuid4().hex[:8]}"
    folder.mkdir()
    path = folder / "ordo-test-reset.db"
    db.dispose()
    monkeypatch.setenv("ORDO_DB_PATH", str(path))
    yield path
    db.dispose()
    for f in sorted(folder.rglob("*"), reverse=True):
        f.unlink() if f.is_file() else f.rmdir()
    folder.rmdir()


def never_asked(host: str) -> bool:
    raise AssertionError(f"SQLite must not ask for the host, but was asked about {host!r}")


class FixedClock:
    """Stands in for db's datetime, so the backup's name is known before the reset."""

    @staticmethod
    def now() -> datetime:
        return datetime(2026, 11, 24, 9, 30, 0)


def test_reset_backs_up_first_and_keeps_the_last_five(own_db, monkeypatch):
    db.upgrade()
    db.ensure_initialized(db.engine(), one_org("Before"))
    monkeypatch.setattr(db, "datetime", FixedClock)
    folder = own_db.parent / "backups"
    folder.mkdir()
    # Made by hand, oldest first, because a real backup waits on the disk: four older backups,
    # one already taken this second, and two of other databases, which are never pruned.
    older = [folder / f"ordo-test-reset-20260101-00000{n}.db" for n in range(4)]
    same_second = folder / "ordo-test-reset-20261124-093000.db"
    others = [folder / "ordo-20260101-000000.db", folder / "ordo-test-reset-x-20260101-000000.db"]
    for age, path in enumerate([*others, *older, same_second]):
        path.write_bytes(b"")
        os.utime(path, (1_700_000_000 + age, 1_700_000_000 + age))

    copy = db.reset(one_org("After"), never_asked)
    assert copy == folder / "ordo-test-reset-20261124-093000-1.db"
    assert set(folder.glob("*.db")) == {*others, *older[1:], same_second, copy}
    assert org_names(db.engine()) == ["After"]
    # A backup is a real database with the data before the reset in it. Opened read-only with
    # sqlite3, because the test guard (rightly) refuses to open anything not named ordo-test-*.db.
    con = sqlite3.connect(f"file:{copy}?mode=ro", uri=True)
    try:
        assert con.execute("SELECT name FROM organizations").fetchall() == [("Before",)]
    finally:
        con.close()


def test_reset_keeps_people(own_db):
    db.upgrade()
    db.ensure_initialized(db.engine(), one_org())
    add_person(db.engine())
    db.reset(one_org("Again"), never_asked)
    assert count(db.engine(), db.users) == 1


def test_reset_that_fails_partway_leaves_the_old_data(own_db):
    db.upgrade()
    db.ensure_initialized(db.engine(), one_org("Kept as it was"))

    def broken(conn):
        one_org("Half")(conn)
        raise RuntimeError("stopped halfway")

    with pytest.raises(RuntimeError):
        db.reset(broken, never_asked)
    assert org_names(db.engine()) == ["Kept as it was"]


def test_is_postgres_is_false_on_sqlite(eng):
    assert db.is_postgres(eng) is False
    with eng.connect() as conn:
        assert db.is_postgres(conn) is False


def test_tests_never_get_a_postgres_engine():
    with pytest.raises(UnsafeDatabase):
        db.make_engine(POSTGRES_URL)


def test_postgres_engine_has_a_checked_pool_of_five_plus_five(monkeypatch):
    monkeypatch.setenv("ORDO_ENV", "")
    monkeypatch.delenv("ORDO_LOCAL", raising=False)
    made = []
    # Stubbed because importing psycopg alone takes most of a second on Windows.
    monkeypatch.setattr(db, "create_engine", lambda url, **options: made.append((url, options)))
    db.make_engine(POSTGRES_URL)
    assert made == [(POSTGRES_URL, {"pool_size": 5, "max_overflow": 5, "pool_pre_ping": True})]


class FakePostgres:
    """Postgres's own functions, recorded, on a SQLite engine, for the paths only Postgres takes."""

    def __init__(self, e: Engine):
        self.locks: list[int] = []
        self.sequences: dict[str, int] = {}
        event.listen(e, "connect", self._install)

    def _install(self, dbapi_conn, _record):
        dbapi_conn.create_function("pg_advisory_xact_lock", 1, self._lock)
        dbapi_conn.create_function("pg_get_serial_sequence", 2, lambda t, c: f"{t}_{c}_seq")
        dbapi_conn.create_function("setval", 3, self._setval)
        dbapi_conn.create_function("nextval", 1, self._nextval)
        dbapi_conn.create_function("greatest", 2, max)

    def _lock(self, key):
        self.locks.append(key)

    def _setval(self, sequence, value, is_called):
        assert is_called == 0, "setval(..., false) makes the next id exactly the value given"
        self.sequences[sequence] = value
        return value

    def _nextval(self, sequence):
        # Like Postgres, a sequence isn't part of the transaction: a rollback doesn't undo this.
        value = self.sequences.get(sequence, 1)
        self.sequences[sequence] = value + 1
        return value


@pytest.fixture
def fake_postgres(monkeypatch):
    path = fresh_path()
    e = db.make_engine(f"sqlite:///{path}")
    fake = FakePostgres(e)
    monkeypatch.setattr(db, "is_postgres", lambda bind: True)
    yield e, fake
    e.dispose()
    remove(path)


@pytest.fixture
def asked_options(monkeypatch):
    """The execution options each connection is asked for (SQLite can't apply Postgres's)."""
    asked: list[dict] = []

    def record(self, **options):
        asked.append(options)
        return self

    monkeypatch.setattr(Connection, "execution_options", record)
    return asked


def test_on_postgres_a_read_sees_one_moment_and_can_write_nothing(
    fake_postgres, monkeypatch, asked_options
):
    e, _ = fake_postgres
    monkeypatch.setattr(db, "engine", lambda: e)
    with db.read() as conn:
        conn.execute(select(1))
    assert asked_options == [{"isolation_level": "REPEATABLE READ", "postgresql_readonly": True}]


def test_on_sqlite_a_read_asks_for_nothing_more(eng, monkeypatch, asked_options):
    monkeypatch.setattr(db, "engine", lambda: eng)
    with db.read() as conn:
        conn.execute(select(1))
    assert asked_options == []


def test_on_postgres_upgrade_runs_the_migrations_under_the_write_lock(fake_postgres):
    e, fake = fake_postgres
    db.upgrade(e)
    assert "alembic_version" in tables(e)
    assert CRM_TABLES | {"users", "ordo_meta"} <= tables(e)
    assert fake.locks == [db.WRITE_LOCK]


def test_on_postgres_every_write_takes_the_advisory_lock_first(fake_postgres, monkeypatch):
    e, fake = fake_postgres
    db.upgrade(e)
    monkeypatch.setattr(db, "engine", lambda: e)
    with db.write() as conn:
        assert fake.locks == [db.WRITE_LOCK, db.WRITE_LOCK]
        one_org()(conn)
    assert count(e, organizations) == 1


def test_on_postgres_the_first_start_moves_the_id_counters_past_the_largest_id(fake_postgres):
    e, fake = fake_postgres
    db.upgrade(e)
    assert db.ensure_initialized(e, one_org(org_id=7)) is True
    assert fake.sequences == {
        "organizations_id_seq": 8,
        "contacts_id_seq": 1,
        "deals_id_seq": 1,
        "products_id_seq": 1,
        "activities_id_seq": 1,
        **{f"{t}_id_seq": 1 for t in BILLING_TABLES | ACCOUNTING_TABLES},
        "companies_id_seq": 2,
        "memberships_id_seq": 1,
    }


def test_on_postgres_a_reset_moves_the_id_counters_too(fake_postgres):
    e, fake = fake_postgres
    db.rebuild(e, one_org(org_id=41))
    assert fake.sequences["organizations_id_seq"] == 42


def test_on_postgres_a_reset_never_moves_an_id_counter_back(fake_postgres):
    e, fake = fake_postgres
    db.rebuild(e, one_org(org_id=41))
    db.rebuild(e, one_org(org_id=3))
    assert fake.sequences["organizations_id_seq"] > 41


def test_on_postgres_a_failed_reset_leaves_the_id_counters_past_the_kept_rows(
    fake_postgres, monkeypatch
):
    e, fake = fake_postgres
    db.rebuild(e, one_org(org_id=50))

    def fail():
        raise RuntimeError("connection lost")

    # settings.now() is called after the counters move, just before the reset is marked done.
    monkeypatch.setattr(db.settings, "now", fail)
    with pytest.raises(RuntimeError):
        db.rebuild(e, one_org(org_id=3))
    assert count(e, organizations) == 1
    assert fake.sequences["organizations_id_seq"] > 50


def test_on_postgres_reset_asks_for_the_project_id_and_keeps_no_backup(fake_postgres, monkeypatch):
    e, _ = fake_postgres
    db.upgrade(e)
    db.ensure_initialized(e, one_org("Before"))
    pooler = e.url.set(
        drivername="postgresql+psycopg",
        username="postgres.abcdefghij",
        host="aws-0-eu-central-1.pooler.supabase.com",
    )
    monkeypatch.setattr(e, "url", pooler)
    monkeypatch.setattr(db, "engine", lambda: e)
    monkeypatch.setenv("SUPABASE_URL", "https://abcdefghij.supabase.co")
    asked: list[str] = []

    def refuse(ref: str) -> bool:
        asked.append(ref)
        return False

    with pytest.raises(db.NotConfirmed):
        db.reset(one_org("After"), refuse)
    assert asked == ["abcdefghij"]
    assert org_names(e) == ["Before"]

    # A database in another project than the app's is refused before anyone is asked.
    monkeypatch.setenv("SUPABASE_URL", "https://otherproject.supabase.co")
    with pytest.raises(WrongProject):
        db.reset(one_org("After"), refuse)
    assert asked == ["abcdefghij"]
    assert org_names(e) == ["Before"]
    monkeypatch.setenv("SUPABASE_URL", "https://abcdefghij.supabase.co")

    # Then it asks which company, and replaces that company's records only, with its ids moved.
    listings: list = []

    def choose(listing):
        listings.append(listing)
        return 1

    def org_after(conn, company_id, offsets):
        row = {"id": 1 + offsets["organizations"], "company_id": company_id, "name": "After"}
        conn.execute(insert(organizations).values(**row, name_key="after", **TIMES))

    assert db.reset(one_org(), lambda ref: True, choose=choose, build_company=org_after) is None
    assert listings == [[(1, "Ordo", 0)]]
    assert org_names(e) == ["After"]
    with pytest.raises(db.NotConfirmed):
        db.reset(one_org(), lambda ref: True, choose=lambda listing: None, build_company=org_after)
    assert org_names(e) == ["After"]
    path = Path(str(e.url.database))
    assert not list((path.parent / "backups").glob(f"{path.stem}-*.db"))
