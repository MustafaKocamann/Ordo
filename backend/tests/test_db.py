import sqlite3
import tempfile
import threading
import uuid
from pathlib import Path

import pytest
from sqlalchemy import func, insert, inspect, select

from ordo import db, seed
from ordo.crm.tables import activities, contacts, deals, organizations

CRM_TABLES = {"organizations", "contacts", "deals", "activities"}


def fresh_path(folder: Path | None = None) -> Path:
    folder = folder or Path(tempfile.gettempdir())
    return folder / f"ordo-test-{uuid.uuid4().hex[:8]}.db"


@pytest.fixture
def eng():
    path = fresh_path()
    e = db.make_engine(path)
    yield e
    e.dispose()
    for s in ("", "-wal", "-shm"):
        Path(str(path) + s).unlink(missing_ok=True)


def tables(e) -> set[str]:
    with e.connect() as c:
        return set(inspect(c).get_table_names())


def count(e, table) -> int:
    with e.connect() as c:
        return c.execute(select(func.count()).select_from(table)).scalar_one()


def test_new_database_is_created_seeded_and_marked(eng):
    assert db.ensure_initialized(eng, seed.build) is True
    assert CRM_TABLES | {"ordo_meta"} <= tables(eng)
    assert count(eng, deals) > 0
    with eng.connect() as c:
        assert db.is_initialized(c)


def test_schema_changes_run_inside_the_transaction(eng):
    with eng.connect() as conn:
        trans = conn.begin()
        db.metadata.create_all(conn)
        trans.rollback()
    assert tables(eng) == set()


def test_first_start_that_fails_partway_leaves_nothing_and_next_start_completes(eng):
    def broken(conn):
        conn.execute(insert(organizations), [{"name": "Half", "name_key": "half", "created_at": "x", "updated_at": "x"}])
        raise RuntimeError("power cut")

    with pytest.raises(RuntimeError):
        db.ensure_initialized(eng, broken)
    assert tables(eng) == set()

    assert db.ensure_initialized(eng, seed.build) is True
    assert count(eng, organizations) == 20
    assert count(eng, deals) == 80


def test_tables_without_the_marker_are_rebuilt(eng):
    with eng.connect() as conn, conn.begin():
        db.metadata.create_all(conn)
        conn.execute(insert(organizations), [{"name": "Junk", "name_key": "junk", "created_at": "x", "updated_at": "x"}])
    assert db.ensure_initialized(eng, seed.build) is True
    with eng.connect() as c:
        names = c.execute(select(organizations.c.name)).scalars().all()
    assert "Junk" not in names and len(names) == 20


def test_marked_database_is_left_alone_even_when_empty(eng):
    db.ensure_initialized(eng, seed.build)
    with eng.connect() as conn, conn.begin():
        for t in (activities, deals, contacts, organizations):
            conn.execute(t.delete())
    assert db.ensure_initialized(eng, seed.build) is False
    assert count(eng, organizations) == 0 and count(eng, deals) == 0


def test_two_starts_at_once_seed_only_once():
    path = fresh_path()
    engines = [db.make_engine(path), db.make_engine(path)]
    results: list[bool] = []
    errors: list[Exception] = []

    def start(e):
        try:
            results.append(db.ensure_initialized(e, seed.build))
        except Exception as exc:  # pragma: no cover - reported below
            errors.append(exc)

    threads = [threading.Thread(target=start, args=(e,)) for e in engines]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    try:
        assert not errors
        assert sorted(results) == [False, True]
        assert count(engines[0], organizations) == 20
    finally:
        for e in engines:
            e.dispose()
        for s in ("", "-wal", "-shm"):
            Path(str(path) + s).unlink(missing_ok=True)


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


def test_reset_backs_up_first_and_keeps_the_last_five(own_db):
    db.ensure_initialized(db.engine(), seed.build)
    copies = [db.reset(seed.build) for _ in range(7)]
    assert all(c is not None and c.parent == own_db.parent / "backups" for c in copies)
    kept = sorted((own_db.parent / "backups").glob("ordo-*.db"))
    assert len(kept) == 5
    assert set(kept) == set(copies[-5:])
    # A backup is a real database with the data in it. Opened read-only with sqlite3,
    # because the test guard (rightly) refuses to open anything not named ordo-test-*.db.
    con = sqlite3.connect(f"file:{copies[-1]}?mode=ro", uri=True)
    try:
        assert con.execute("SELECT count(*) FROM deals").fetchone()[0] == 80
    finally:
        con.close()


def test_reset_that_fails_partway_leaves_the_old_data(own_db):
    db.ensure_initialized(db.engine(), seed.build)
    with db.engine().connect() as conn, conn.begin():
        conn.execute(organizations.update().where(organizations.c.id == 1).values(name="Kept as it was"))
    before = count(db.engine(), activities)

    def broken(conn):
        seed.build(conn)
        raise RuntimeError("stopped halfway")

    with pytest.raises(RuntimeError):
        db.reset(broken)
    with db.engine().connect() as c:
        assert c.execute(select(organizations.c.name).where(organizations.c.id == 1)).scalar_one() == "Kept as it was"
    assert count(db.engine(), activities) == before
