"""The database: engine, SQLite setup, first start and reset.

SQLite-only details live here, so a later move to Postgres changes this file and settings.py.
"""

import sqlite3
from collections.abc import Callable, Generator
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from sqlalchemy import (
    Column,
    Connection,
    Engine,
    MetaData,
    String,
    Table,
    create_engine,
    event,
    insert,
    inspect,
    select,
)

from ordo import settings

metadata = MetaData()

ordo_meta = Table(
    "ordo_meta",
    metadata,
    Column("key", String, primary_key=True),
    Column("value", String, nullable=False),
)

Build = Callable[[Connection], None]
KEEP_BACKUPS = 5

_engine: Engine | None = None


def make_engine(path: Path) -> Engine:
    settings.check_db_path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    eng = create_engine(f"sqlite:///{path}")

    @event.listens_for(eng, "connect")
    def _connect(dbapi_conn, _record):
        # Let SQLAlchemy issue BEGIN itself, so CREATE TABLE runs inside the transaction too.
        dbapi_conn.isolation_level = None
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA busy_timeout = 5000")
        cur.execute("PRAGMA foreign_keys = ON")
        try:
            # WAL is stored in the file. SQLite doesn't wait for locks on this switch, so if
            # another connection holds one, that connection or the next one makes the switch.
            cur.execute("PRAGMA journal_mode = WAL")
        except sqlite3.OperationalError:
            pass
        cur.close()

    @event.listens_for(eng, "begin")
    def _begin(conn: Connection):
        immediate = conn.get_execution_options().get("immediate")
        conn.exec_driver_sql("BEGIN IMMEDIATE" if immediate else "BEGIN")

    return eng


def engine() -> Engine:
    global _engine
    if _engine is None:
        _engine = make_engine(settings.db_path())
    return _engine


def dispose() -> None:
    global _engine
    if _engine is not None:
        _engine.dispose()
        _engine = None


@contextmanager
def write() -> Generator[Connection]:
    """A write transaction that takes the write lock at the start (BEGIN IMMEDIATE)."""
    with engine().connect().execution_options(immediate=True) as conn, conn.begin():
        yield conn


def _write_all(conn: Connection, build: Build) -> None:
    metadata.drop_all(conn)
    metadata.create_all(conn)
    build(conn)
    conn.execute(insert(ordo_meta).values(key="initialized_at", value=settings.now().isoformat()))


def is_initialized(conn: Connection) -> bool:
    if not inspect(conn).has_table("ordo_meta"):
        return False
    return (
        conn.execute(select(ordo_meta.c.value).where(ordo_meta.c.key == "initialized_at")).first()
        is not None
    )


def ensure_initialized(eng: Engine, build: Build) -> bool:
    """Run the first start if it never finished. Returns True if it ran.

    Schema, sample data and the ordo_meta row go in one transaction, so a first start that
    stops partway leaves nothing behind and the next start does it again in full. A marked
    database is left alone, even when every table is empty.
    """
    with eng.connect().execution_options(immediate=True) as conn, conn.begin():
        if is_initialized(conn):
            return False
        _write_all(conn, build)
        return True


def rebuild(eng: Engine, build: Build) -> None:
    """Replace every table and all data in one transaction."""
    with eng.connect().execution_options(immediate=True) as conn, conn.begin():
        _write_all(conn, build)


def backup(path: Path) -> Path | None:
    """Copy the database to data/backups/ordo-YYYYMMDD-HHMMSS.db and keep the last five."""
    if not path.exists():
        return None
    folder = path.parent / "backups"
    folder.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    target = folder / f"ordo-{stamp}.db"
    n = 1
    while target.exists():
        target = folder / f"ordo-{stamp}-{n}.db"
        n += 1
    src = sqlite3.connect(path)
    dst = sqlite3.connect(target)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()
    for old in sorted(folder.glob("ordo-*.db"), key=lambda p: p.stat().st_mtime)[:-KEEP_BACKUPS]:
        old.unlink()
    return target


def reset(build: Build) -> Path | None:
    """Back up, then replace all data with what build writes."""
    path = settings.db_path()
    copy = backup(path)
    rebuild(engine(), build)
    return copy
