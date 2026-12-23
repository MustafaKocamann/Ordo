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
