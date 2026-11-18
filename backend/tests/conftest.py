"""Point every test at a throwaway database before anything imports the app."""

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

from ordo import settings  # noqa: E402

if os.path.normcase(str(TEST_DB.resolve())) == os.path.normcase(str(settings.REAL_DB.resolve())):
    pytest.exit("The test database resolves to data/ordo.db. Stopping before anything is touched.", returncode=2)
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
