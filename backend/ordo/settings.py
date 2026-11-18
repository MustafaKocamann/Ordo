"""Settings from the environment: where the database is, what "today" is, and the test guard."""

import os
import tempfile
from datetime import date, datetime
from fnmatch import fnmatch
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REAL_DB = ROOT / "data" / "ordo.db"


class UnsafeDatabase(RuntimeError):
    """Raised when a test run points at a database it must not touch."""


def _norm(path: Path) -> str:
    return os.path.normcase(str(path.resolve()))


def check_db_path(path: Path, env: str | None = None) -> Path:
    """With ORDO_ENV=test, allow only ordo-test-*.db inside the system temp folder."""
    env = os.environ.get("ORDO_ENV", "") if env is None else env
    if env != "test":
        return path
    temp = _norm(Path(tempfile.gettempdir()))
    full = _norm(path)
    if full == _norm(REAL_DB):
        raise UnsafeDatabase(f"Tests must never open the real database: {path}")
    if not full.startswith(temp + os.sep):
        raise UnsafeDatabase(f"Test databases must be in the temp folder ({temp}), not {path}")
    if not fnmatch(path.name.lower(), "ordo-test-*.db"):
        raise UnsafeDatabase(f"Test databases must be named ordo-test-*.db, not {path.name}")
    return path


def db_path() -> Path:
    raw = os.environ.get("ORDO_DB_PATH")
    path = Path(raw) if raw else REAL_DB
    if os.environ.get("ORDO_ENV") == "test" and not raw:
        raise UnsafeDatabase("ORDO_ENV=test needs ORDO_DB_PATH set to a test database")
    return check_db_path(path)


def today() -> date:
    raw = os.environ.get("ORDO_TODAY")
    return date.fromisoformat(raw) if raw else date.today()


def now() -> datetime:
    """The local time, on today()'s date, to the second."""
    return datetime.combine(today(), datetime.now().time()).replace(microsecond=0)
