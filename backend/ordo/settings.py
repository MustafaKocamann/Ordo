"""Settings from the environment: the database, Supabase, OpenRouter, local mode, "today", and the
test guard."""

import os
import tempfile
from datetime import date, datetime
from fnmatch import fnmatch
from pathlib import Path
from typing import NamedTuple
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"
LOCAL_DB = DATA_DIR / "ordo-local.db"

POSTGRES_PREFIXES = ("postgres://", "postgresql://")

OPENROUTER_MODEL = "openrouter/free"
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
# The only hosts test mode lets Copilot reach: the tests' own fake OpenRouter.
TEST_OPENROUTER_HOSTS = ("127.0.0.1", "localhost")


class UnsafeDatabase(RuntimeError):
    """Raised when a test run points at a database it must not touch."""


class MissingSetting(RuntimeError):
    """Raised when a setting Ordo needs outside local mode isn't there."""


class WrongProject(RuntimeError):
    """Raised when the database and SUPABASE_URL don't name one and the same Supabase project."""


class LocalModeOnRender(RuntimeError):
    """Raised when local mode is asked for on Render, where it would accept the local password."""


class UnsafeOpenRouter(RuntimeError):
    """Raised when a test run points Copilot at a model off this computer."""


class OpenRouter(NamedTuple):
    key: str
    model: str
    base_url: str


def _norm(path: Path) -> str:
    return os.path.normcase(str(path.resolve()))


def _is_test(env: str | None = None) -> bool:
    return (os.environ.get("ORDO_ENV", "") if env is None else env) == "test"


def check_db_path(path: Path, env: str | None = None) -> Path:
    """With ORDO_ENV=test, allow only ordo-test-*.db inside the system temp folder."""
    if not _is_test(env):
        return path
    temp = _norm(Path(tempfile.gettempdir()))
    full = _norm(path)
    if full.startswith(_norm(DATA_DIR) + os.sep):
        raise UnsafeDatabase(f"Tests must never open a file in data/: {path}")
    if not full.startswith(temp + os.sep):
        raise UnsafeDatabase(f"Test databases must be in the temp folder ({temp}), not {path}")
    if not fnmatch(path.name.lower(), "ordo-test-*.db"):
        raise UnsafeDatabase(f"Test databases must be named ordo-test-*.db, not {path.name}")
    return path


def is_local() -> bool:
    """True in test mode (ORDO_ENV=test) and local mode (ORDO_LOCAL=1): SQLite and local sign-in."""
    local = _is_test() or os.environ.get("ORDO_LOCAL") == "1"
    if local and os.environ.get("RENDER"):
        raise LocalModeOnRender(
            "Local mode can't run on Render. Unset ORDO_LOCAL and ORDO_ENV there."
        )
    return local


def db_path() -> Path:
    """The SQLite file local mode uses: ORDO_DB_PATH, or data/ordo-local.db."""
    raw = os.environ.get("ORDO_DB_PATH")
    if _is_test() and not raw:
        raise UnsafeDatabase("ORDO_ENV=test needs ORDO_DB_PATH set to a test database")
    return check_db_path(Path(raw) if raw else LOCAL_DB)


def _required(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise MissingSetting(f"{name} isn't set. Put it in .env, or run npm run dev:local.")
    return value


def database_url() -> str:
    """SQLite in local mode, whatever DATABASE_URL says; otherwise DATABASE_URL, for psycopg."""
    if is_local():
        return f"sqlite:///{db_path()}"
    url = _required("DATABASE_URL")
    for prefix in POSTGRES_PREFIXES:
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url.removeprefix(prefix)
    return url


def supabase() -> tuple[str, str]:
    """The Supabase project's URL, without a trailing slash, and its publishable key.

    Refused in local mode and the tests, which sign in locally and must never reach Supabase.
    """
    if is_local():
        raise UnsafeDatabase("Local mode and the tests sign in locally, never through Supabase")
    return _required("SUPABASE_URL").rstrip("/"), _required("SUPABASE_PUBLISHABLE_KEY")


def openrouter() -> OpenRouter | None:
    """Copilot's key, model and address, or None with no key, which turns Copilot off.

    In test mode the address must be on this computer, so no test can reach a real model.
    """
    key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not key:
        return None
    model = os.environ.get("OPENROUTER_MODEL", "").strip() or OPENROUTER_MODEL
    base_url = (os.environ.get("OPENROUTER_BASE_URL", "").strip() or OPENROUTER_BASE_URL).rstrip(
        "/"
    )
    if _is_test() and urlsplit(base_url).hostname not in TEST_OPENROUTER_HOSTS:
        raise UnsafeOpenRouter(
            f"Tests may reach only a fake OpenRouter on this computer, not {base_url}"
        )
    return OpenRouter(key, model, base_url)


def project_ref(db_user: str | None, db_host: str | None) -> str:
    """The ID of the Supabase project the database is in, checked against SUPABASE_URL.

    The session pooler names the project in the user (postgres.<ID>), a direct connection in the
    host (db.<ID>.supabase.co). WrongProject when the database names none, or another project than
    SUPABASE_URL, so a reset can't reach a database the app doesn't use.
    """
    user, host = (db_user or "").lower(), (db_host or "").lower()
    if user.startswith("postgres.") and user != "postgres.":
        ref = user.removeprefix("postgres.")
    elif host.startswith("db.") and host.endswith(".supabase.co") and host.count(".") == 3:
        ref = host.removeprefix("db.").removesuffix(".supabase.co")
    else:
        raise WrongProject(
            "DATABASE_URL names no Supabase project: its user should be postgres.<project ID>, "
            "or its host db.<project ID>.supabase.co."
        )
    api = (urlsplit(_required("SUPABASE_URL")).hostname or "").lower()
    if api != f"{ref}.supabase.co":
        raise WrongProject(
            f"DATABASE_URL is in project {ref}, but SUPABASE_URL is {api or 'empty'}. "
            "Both must name the same project."
        )
    return ref


def today() -> date:
    raw = os.environ.get("ORDO_TODAY")
    return date.fromisoformat(raw) if raw else date.today()


def now() -> datetime:
    """The local time, on today()'s date, to the second."""
    return datetime.combine(today(), datetime.now().time()).replace(microsecond=0)
