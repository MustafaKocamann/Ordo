"""Point every test at a throwaway database before anything imports the app."""

import json
import os
import tempfile
import uuid
from pathlib import Path

import pytest

TEST_DB = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
TODAY = "2026-11-18"

os.environ["ORDO_ENV"] = "test"
os.environ["ORDO_DB_PATH"] = str(TEST_DB)
os.environ["ORDO_TODAY"] = TODAY
# A developer's own OpenRouter settings never reach a test: each Copilot test sets its own.
for name in ("OPENROUTER_API_KEY", "OPENROUTER_MODEL", "OPENROUTER_BASE_URL"):
    os.environ.pop(name, None)

from ordo import settings

if TEST_DB.resolve().is_relative_to(settings.DATA_DIR.resolve()):
    pytest.exit(
        "The test database resolves to a file in data/. Stopping before anything is touched.",
        returncode=2,
    )
settings.db_path()  # raises UnsafeDatabase if the guard refuses it


def pytest_sessionfinish(session, exitstatus):
    from ordo import db

    db.dispose()
    for suffix in ("", "-wal", "-shm"):
        Path(str(TEST_DB) + suffix).unlink(missing_ok=True)


def _signed_in_client(build):
    """A client on a database rebuilt with build, signed in as Ayşe."""
    from fastapi.testclient import TestClient

    from ordo import auth, db
    from ordo.main import app

    db.rebuild(db.engine(), build)
    auth.forget_users()
    with TestClient(app) as c:
        as_user_id(c, auth.AYSE.id)
        yield c


def as_user_id(c, user_id: str):
    """Send one local account's token on every later request from this client."""
    from ordo import auth

    account = next(a for a in auth.LOCAL_ACCOUNTS if a.id == user_id)
    c.headers["Authorization"] = f"Bearer {auth.local_token(account)}"
    return c


@pytest.fixture
def client():
    """A client on a freshly seeded database, signed in as Ayşe."""
    from ordo import seed

    yield from _signed_in_client(seed.build)


def _empty_company(conn):
    """An empty company with its books open, whose members are Ayşe and Sam."""
    from sqlalchemy import insert

    from ordo import auth, companies, settings

    now = settings.now().isoformat()
    conn.execute(
        insert(companies.companies).values(
            id=1, name="Ordo Test", books_opened_at=now, created_at=now, updated_at=now
        )
    )
    conn.execute(
        insert(companies.memberships),
        [{"company_id": 1, "email_key": a.email, "created_at": now} for a in (auth.AYSE, auth.SAM)],
    )


@pytest.fixture
def empty_client():
    """A client on an initialized database with an empty company, signed in as Ayşe, a member."""
    yield from _signed_in_client(_empty_company)


@pytest.fixture
def anon_client(client):
    """A second client on client's app and seeded database, sending no token."""
    from fastapi.testclient import TestClient

    with TestClient(client.app) as c:
        yield c


@pytest.fixture
def as_user():
    """as_user(client, user_id) switches the client to another local account, such as auth.SAM.id."""
    return as_user_id


CASES = json.loads((settings.ROOT / "shared" / "cases.json").read_text(encoding="utf-8"))


def api_rules(schema: str):
    """The cases.json rules that apply to the API for one schema."""
    return [c for c in CASES["rules"] if c["schema"] == schema and "api" in c]


@pytest.fixture
def check_rule():
    """Send one case to the API on top of a valid base record, and check the verdict and message."""

    def run(client, path: str, case: dict, links: dict | None = None):
        base = CASES["bases"][case["schema"]]["api"]
        body = {k: (links or {}).get(v, v) if isinstance(v, str) else v for k, v in base.items()}
        field = case.get("api_field", case["field"])
        body[field] = case["api"]
        r = client.post(path, json=body)
        if case["message"] is None:
            assert r.status_code == 201, r.text
        else:
            assert r.status_code == 422, r.text
            assert r.json()["error"]["fields"].get(field) == case["message"], r.text

    return run


# --- Companies: whose rows are whose


def _parent(table):
    """A lines table's link to its document or entry: its required link to a table with a company."""
    for fk in table.foreign_keys:
        if not fk.parent.nullable and "company_id" in fk.column.table.c:
            return fk
    raise AssertionError(f"{table.name} has neither a company_id nor a document or entry")


ORDO_WIDE = ("users", "companies", "ordo_meta")


def _record_tables():
    """Every table but the Ordo-wide ones no company owns."""
    import ordo.main  # noqa: F401  (every table is in metadata once the app is imported)
    from ordo.db import metadata

    return [t for t in metadata.sorted_tables if t.name not in ORDO_WIDE]


def company_rows(conn, company_id: int) -> dict[str, list[tuple]]:
    """Every row of one company in every table, lines through their document or entry, with
    its companies row: a snapshot to compare after another company's requests."""
    from sqlalchemy import select

    from ordo.companies import companies

    out = {
        "companies": [
            tuple(r) for r in conn.execute(select(companies).where(companies.c.id == company_id))
        ]
    }
    for table in _record_tables():
        if "company_id" in table.c:
            q = select(table).where(table.c.company_id == company_id)
        else:
            parent = _parent(table)
            owner = parent.column.table
            q = (
                select(table)
                .join(owner, parent.parent == parent.column)
                .where(owner.c.company_id == company_id)
            )
        out[table.name] = sorted(tuple(r) for r in conn.execute(q))
    return out


def links_across_companies(conn) -> list[str]:
    """Every link from a row to a row of another company, over every foreign key in metadata but
    those to users and companies; a line's company is its document's or entry's."""
    from sqlalchemy import func, select

    found = []
    for table in _record_tables():
        parent = None if "company_id" in table.c else _parent(table)
        for fk in table.foreign_keys:
            target = fk.column.table
            if target.name in ("users", "companies") or fk is parent:
                continue
            ref = target.alias("ref")
            q = select(func.count()).select_from(
                table.join(ref, fk.parent == ref.c[fk.column.name])
            )
            if parent is None:
                mine = table.c.company_id
            else:
                owner = parent.column.table.alias("owner")
                q = q.join(owner, parent.parent == owner.c[parent.column.name])
                mine = owner.c.company_id
            n = conn.execute(q.where(mine != ref.c.company_id)).scalar_one()
            if n:
                found.append(f"{n} {table.name}.{fk.parent.name} linked to another company")
    return found
