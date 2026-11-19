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

from ordo import settings

if os.path.normcase(str(TEST_DB.resolve())) == os.path.normcase(str(settings.REAL_DB.resolve())):
    pytest.exit(
        "The test database resolves to data/ordo.db. Stopping before anything is touched.",
        returncode=2,
    )
settings.db_path()  # raises UnsafeDatabase if the guard refuses it


def pytest_sessionfinish(session, exitstatus):
    from ordo import db

    db.dispose()
    for suffix in ("", "-wal", "-shm"):
        Path(str(TEST_DB) + suffix).unlink(missing_ok=True)


@pytest.fixture
def client():
    """A client on a freshly seeded database."""
    from fastapi.testclient import TestClient

    from ordo import db, seed
    from ordo.main import app

    db.rebuild(db.engine(), seed.build)
    with TestClient(app) as c:
        yield c


@pytest.fixture
def empty_client():
    """A client on an initialized database with no records."""
    from fastapi.testclient import TestClient

    from ordo import db
    from ordo.main import app

    db.rebuild(db.engine(), lambda conn: None)
    with TestClient(app) as c:
        yield c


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
