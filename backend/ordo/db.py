"""The database: engine for Postgres or SQLite, write lock, migrations, first start and reset.

What differs between Postgres and SQLite is kept in this file.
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
    false,
    func,
    insert,
    inspect,
    make_url,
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

# The people who have signed in, so records can name who added them. Kept by a reset.
users = Table(
    "users",
    metadata,
    Column("id", String, primary_key=True),
    Column("email", String, nullable=False),
    Column("name", String),
    Column("created_at", String, nullable=False),
    Column("updated_at", String, nullable=False),
)

Build = Callable[[Connection], None]
# Writes the sample records into one company, every id moved by its table's offset.
CompanyBuild = Callable[[Connection, int, dict[str, int]], None]
# Given each company's id, name and number of members, the one to reset, or None.
CompanyChoice = Callable[[list[tuple[int, str, int]]], int | None]
# Tables that hold no company's records: the people, the companies and their members.
NOT_RECORDS = ("users", "ordo_meta", "companies", "memberships")
KEEP_BACKUPS = 5
MIGRATIONS = Path(__file__).parent / "migrations"
# Any fixed number will do: every write in Ordo takes this one advisory lock on Postgres.
WRITE_LOCK = 4_242_001

_engine: Engine | None = None


OUT_OF_DATE = (
    "This local database is from before companies. "
    "Run npm run seed:local to rebuild it (it keeps a backup)."
)


class NotConfirmed(Exception):
    """Raised when a reset of the shared database isn't confirmed with its project ID."""


class OutOfDate(RuntimeError):
    """Raised when a SQLite file's tables lack columns that metadata has."""


def _sqlite_engine(url: str) -> Engine:
    path = Path(str(make_url(url).database))
    settings.check_db_path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    eng = create_engine(url)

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


def make_engine(url: str) -> Engine:
    """An engine for a sqlite:/// or postgresql+psycopg:// URL. Tests get SQLite only."""
    if make_url(url).get_backend_name() == "sqlite":
        return _sqlite_engine(url)
    if settings.is_local():
        raise settings.UnsafeDatabase("Local mode and the tests use SQLite only, never Postgres")
    return create_engine(url, pool_size=5, max_overflow=5, pool_pre_ping=True)


def is_postgres(bind: Engine | Connection) -> bool:
    return bind.dialect.name == "postgresql"


def engine() -> Engine:
    global _engine
    if _engine is None:
        _engine = make_engine(settings.database_url())
    return _engine


def dispose() -> None:
    global _engine
    if _engine is not None:
        _engine.dispose()
        _engine = None


@contextmanager
def _transaction(eng: Engine) -> Generator[Connection]:
    """A transaction that takes the write lock first, so writes take turns on both databases."""
    # On SQLite, "immediate" makes it BEGIN IMMEDIATE (see _sqlite_engine).
    with eng.connect().execution_options(immediate=True) as conn, conn.begin():
        if is_postgres(conn):
            conn.execute(select(func.pg_advisory_xact_lock(WRITE_LOCK)))
        yield conn


@contextmanager
def read() -> Generator[Connection]:
    """A read-only transaction whose queries all see the data as it was when the first one ran.

    Postgres's default (READ COMMITTED) gives each query its own moment, so a save that lands
    between two queries would show in one and not the other. SQLite's transaction already reads
    from one moment.
    """
    with engine().connect() as conn:
        if is_postgres(conn):
            conn.execution_options(isolation_level="REPEATABLE READ", postgresql_readonly=True)
        with conn.begin():
            yield conn


@contextmanager
def write() -> Generator[Connection]:
    """A write transaction that holds the write lock from its start."""
    with _transaction(engine()) as conn:
        yield conn


def migrate(conn: Connection) -> None:
    """Run the Alembic migrations up to the latest, inside the connection's transaction."""
    # Imported here: only Postgres needs Alembic, and importing it slows every start on SQLite.
    from alembic import command
    from alembic.config import Config

    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS))
    config.attributes["connection"] = conn
    command.upgrade(config, "head")


def _lacks_columns(conn: Connection) -> bool:
    """Whether a table already in the file lacks a column metadata has: create_all adds none."""
    found = inspect(conn)
    for table in metadata.sorted_tables:
        if found.has_table(table.name):
            have = {column["name"] for column in found.get_columns(table.name)}
            if {column.name for column in table.columns} - have:
                return True
    return False


def upgrade(eng: Engine | None = None, *, rebuild: bool = False) -> None:
    """Bring the schema up to date: Alembic on Postgres, create_all on SQLite.

    A SQLite file from before a column was added stops with OutOfDate, unless this is a rebuild,
    which drops every table but users and makes them again.
    """
    # Imported here because the tables modules import this one; they put the tables on metadata.
    from ordo import companies  # noqa: F401
    from ordo.accounting import tables as accounting_tables  # noqa: F401
    from ordo.billing import tables as billing_tables  # noqa: F401
    from ordo.crm import tables  # noqa: F401

    with _transaction(eng or engine()) as conn:
        if is_postgres(conn):
            migrate(conn)
            return
        if _lacks_columns(conn):
            if not rebuild:
                raise OutOfDate(OUT_OF_DATE)
            metadata.drop_all(conn, tables=[t for t in metadata.sorted_tables if t is not users])
        metadata.create_all(conn)


def is_initialized(conn: Connection) -> bool:
    marker = select(ordo_meta.c.value).where(ordo_meta.c.key == "initialized_at")
    return conn.execute(marker).first() is not None


def _move_id_counters(conn: Connection) -> None:
    """On Postgres, move each id sequence forward so the next id is past the largest.

    The seed writes its own ids, which the sequences don't see, so they'd still start at 1.
    A sequence never moves back: Postgres doesn't undo setval when the transaction rolls back,
    so a failed reset that brought back the old rows would leave ids that are already taken.
    """
    if not is_postgres(conn):
        return
    for table in metadata.sorted_tables:
        column = table.autoincrement_column
        if column is None:
            continue
        sequence = func.pg_get_serial_sequence(table.name, column.name)
        past_largest = func.coalesce(func.max(column), 0) + 1
        next_id = func.greatest(past_largest, func.nextval(sequence))
        conn.execute(select(func.setval(sequence, next_id, false())))


def _write_all(conn: Connection, build: Build) -> None:
    """Delete every row except people's, write what build gives, and mark the start as done."""
    for table in reversed(metadata.sorted_tables):
        if table is not users:
            conn.execute(table.delete())
    build(conn)
    _move_id_counters(conn)
    conn.execute(insert(ordo_meta).values(key="initialized_at", value=settings.now().isoformat()))


def ensure_initialized(eng: Engine, build: Build) -> bool:
    """Run the first start if it never finished. Returns True if it ran.

    The schema must be in place (see upgrade). The sample data and the ordo_meta row go in one
    transaction, so a first start that stops partway leaves nothing behind and the next start does
    it again in full. A marked database is left alone, even when every table is empty.
    """
    with _transaction(eng) as conn:
        if is_initialized(conn):
            return False
        _write_all(conn, build)
        return True


def rebuild(eng: Engine, build: Build) -> None:
    """Bring the schema up to date, then replace all records in one transaction."""
    upgrade(eng, rebuild=True)
    with _transaction(eng) as conn:
        _write_all(conn, build)


def backup(path: Path) -> Path | None:
    """Copy the file to backups/<name>-YYYYMMDD-HHMMSS.db next to it, and keep the last five."""
    if not path.exists():
        return None
    folder = path.parent / "backups"
    folder.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    target = folder / f"{path.stem}-{stamp}.db"
    n = 1
    while target.exists():
        target = folder / f"{path.stem}-{stamp}-{n}.db"
        n += 1
    src = sqlite3.connect(path)
    dst = sqlite3.connect(target)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()
    # Only this file's copies: <stem>-YYYYMMDD-HHMMSS.db, or with -n after it. A looser
    # <stem>-*.db would also prune ordo-local-*.db when the stem is "ordo".
    mine = f"{path.stem}-{'[0-9]' * 8}-{'[0-9]' * 6}*.db"
    copies = sorted(folder.glob(mine), key=lambda p: p.stat().st_mtime)
    for old in copies[:-KEEP_BACKUPS]:
        old.unlink()
    return target


def _records_of(table: Table, company_id: int):
    """The table's rows in the company: a lines table's through its document or entry."""
    if "company_id" in table.c:
        return table.c.company_id == company_id
    parent = next(
        fk
        for fk in table.foreign_keys
        if not fk.parent.nullable and "company_id" in fk.column.table.c
    )
    owner = parent.column.table
    return parent.parent.in_(select(owner.c.id).where(owner.c.company_id == company_id))


def companies_with_members(conn: Connection) -> list[tuple[int, str, int]]:
    companies, memberships = metadata.tables["companies"], metadata.tables["memberships"]
    members = (
        select(func.count()).where(memberships.c.company_id == companies.c.id).scalar_subquery()
    )
    q = select(companies.c.id, companies.c.name, members).order_by(companies.c.name)
    return [(r[0], r[1], r[2]) for r in conn.execute(q)]


def replace_company(eng: Engine, company_id: int, build_company: CompanyBuild) -> None:
    """Replace one company's records, its journal included, with the sample records, in one
    transaction. Its profile and members, every other company and the people stay.

    The sample records' ids are moved past each table's largest, and their links with them, so
    they take no id another company's rows have; the id counters are then moved past them.
    The schema must be in place (see upgrade).
    """
    records = [t for t in metadata.sorted_tables if t.name not in NOT_RECORDS]
    with _transaction(eng) as conn:
        for table in reversed(records):
            conn.execute(table.delete().where(_records_of(table, company_id)))
        offsets = {
            t.name: conn.execute(select(func.coalesce(func.max(t.c.id), 0))).scalar_one()
            for t in records
        }
        build_company(conn, company_id, offsets)
        _move_id_counters(conn)


def reset(
    build: Build,
    confirm: Callable[[str], bool],
    *,
    choose: CompanyChoice | None = None,
    build_company: CompanyBuild | None = None,
) -> Path | None:
    """Replace the data with the sample data. Returns the backup, if one was made.

    On Postgres, the shared database, it checks that the database and SUPABASE_URL name the same
    Supabase project (settings.WrongProject if not), asks confirm() with the project's ID, then
    choose() which company, and replaces that company's records only with build_company; it keeps
    no backup, and any refusal means nothing was changed. On SQLite it backs the file up first and
    rebuilds the whole file with build.
    """
    eng = engine()
    if is_postgres(eng):
        if not confirm(settings.project_ref(eng.url.username, eng.url.host)):
            raise NotConfirmed
        upgrade(eng)
        with eng.connect() as conn:
            listing = companies_with_members(conn)
        company_id = None if choose is None else choose(listing)
        if company_id is None or build_company is None:
            raise NotConfirmed
        replace_company(eng, company_id, build_company)
        return None
    copy = backup(Path(str(eng.url.database)))
    rebuild(eng, build)
    return copy
