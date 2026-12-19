import tempfile
from datetime import date
from pathlib import Path

import pytest

from ordo import db, settings
from ordo.settings import (
    LocalModeOnRender,
    MissingSetting,
    UnsafeDatabase,
    UnsafeOpenRouter,
    WrongProject,
    check_db_path,
)

TEMP = Path(tempfile.gettempdir())
FAKE_DATABASE_URL = "postgresql://u:p@203.0.113.1:5432/x"


@pytest.fixture
def outside_local_mode(monkeypatch):
    """The settings as `npm run dev` and Render see them: neither test mode nor local mode."""
    monkeypatch.setenv("ORDO_ENV", "")
    monkeypatch.delenv("ORDO_LOCAL", raising=False)
    monkeypatch.delenv("RENDER", raising=False)


def test_guard_refuses_the_files_in_data():
    with pytest.raises(UnsafeDatabase):
        check_db_path(settings.DATA_DIR / "ordo.db", env="test")
    with pytest.raises(UnsafeDatabase):
        check_db_path(settings.LOCAL_DB, env="test")


def test_guard_refuses_path_outside_temp():
    with pytest.raises(UnsafeDatabase):
        check_db_path(settings.ROOT / "data" / "ordo-test-x.db", env="test")


def test_guard_refuses_wrong_name_in_temp():
    with pytest.raises(UnsafeDatabase):
        check_db_path(TEMP / "ordo.db", env="test")
    with pytest.raises(UnsafeDatabase):
        check_db_path(TEMP / "customers.db", env="test")


def test_guard_refuses_temp_lookalike_folder():
    with pytest.raises(UnsafeDatabase):
        check_db_path(Path(str(TEMP) + "-other") / "ordo-test-x.db", env="test")


def test_guard_allows_test_database_in_temp():
    path = TEMP / "ordo-test-abc.db"
    assert check_db_path(path, env="test") == path
    assert check_db_path(TEMP / "sub" / "ordo-test-1.db", env="test")


def test_without_test_env_the_normal_path_works():
    assert check_db_path(settings.LOCAL_DB, env="") == settings.LOCAL_DB


def test_test_env_without_path_is_refused(monkeypatch):
    monkeypatch.delenv("ORDO_DB_PATH")
    with pytest.raises(UnsafeDatabase):
        settings.db_path()


def test_guard_runs_before_the_engine_opens_anything(monkeypatch):
    monkeypatch.setenv("ORDO_DB_PATH", str(settings.LOCAL_DB))
    before = settings.LOCAL_DB.exists() and settings.LOCAL_DB.stat().st_mtime
    with pytest.raises(UnsafeDatabase):
        settings.database_url()
    with pytest.raises(UnsafeDatabase):
        db.make_engine(f"sqlite:///{settings.LOCAL_DB}")
    assert (settings.LOCAL_DB.exists() and settings.LOCAL_DB.stat().st_mtime) == before


def test_test_mode_ignores_supabase_settings(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", FAKE_DATABASE_URL)
    monkeypatch.setenv("SUPABASE_URL", "https://203.0.113.1")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "x")
    monkeypatch.delenv("ORDO_LOCAL", raising=False)
    assert settings.is_local() is True
    url = settings.database_url()
    assert url.startswith("sqlite:///")
    assert url == f"sqlite:///{settings.db_path()}"
    assert "203.0.113.1" not in url
    with pytest.raises(UnsafeDatabase):
        settings.supabase()


def test_local_mode_refuses_supabase(monkeypatch, outside_local_mode):
    monkeypatch.setenv("ORDO_LOCAL", "1")
    monkeypatch.setenv("SUPABASE_URL", "https://203.0.113.1")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "x")
    with pytest.raises(UnsafeDatabase):
        settings.supabase()


def test_local_mode_uses_the_local_file_and_ignores_database_url(monkeypatch, outside_local_mode):
    monkeypatch.setenv("ORDO_LOCAL", "1")
    monkeypatch.setenv("DATABASE_URL", FAKE_DATABASE_URL)
    monkeypatch.delenv("ORDO_DB_PATH")
    assert settings.is_local() is True
    assert settings.database_url() == f"sqlite:///{settings.LOCAL_DB}"


@pytest.mark.parametrize(("env", "local"), [("test", ""), ("", "1")])
def test_local_mode_refuses_to_start_on_render(monkeypatch, env, local):
    monkeypatch.setenv("ORDO_ENV", env)
    monkeypatch.setenv("ORDO_LOCAL", local)
    monkeypatch.setenv("RENDER", "true")
    with pytest.raises(LocalModeOnRender):
        settings.is_local()
    with pytest.raises(LocalModeOnRender):
        settings.database_url()


def test_outside_local_mode_is_not_local(outside_local_mode):
    assert settings.is_local() is False


def test_render_without_local_mode_is_fine(monkeypatch, outside_local_mode):
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setenv("DATABASE_URL", FAKE_DATABASE_URL)
    assert settings.is_local() is False
    assert settings.database_url() == "postgresql+psycopg://u:p@203.0.113.1:5432/x"


@pytest.mark.parametrize("value", [None, "", "  "])
def test_a_missing_database_url_says_so(monkeypatch, outside_local_mode, value):
    if value is None:
        monkeypatch.delenv("DATABASE_URL", raising=False)
    else:
        monkeypatch.setenv("DATABASE_URL", value)
    with pytest.raises(MissingSetting) as caught:
        settings.database_url()
    assert str(caught.value) == "DATABASE_URL isn't set. Put it in .env, or run npm run dev:local."


@pytest.mark.parametrize(
    ("given", "used"),
    [
        ("postgres://u:p@h.example:5432/db", "postgresql+psycopg://u:p@h.example:5432/db"),
        ("postgresql://u:p@h.example:5432/db", "postgresql+psycopg://u:p@h.example:5432/db"),
        (
            "postgresql+psycopg://u:p@h.example:5432/db",
            "postgresql+psycopg://u:p@h.example:5432/db",
        ),
        (" postgres://u:p@h.example/db\n", "postgresql+psycopg://u:p@h.example/db"),
    ],
)
def test_postgres_urls_use_psycopg(monkeypatch, outside_local_mode, given, used):
    monkeypatch.setenv("DATABASE_URL", given)
    assert settings.database_url() == used


def test_supabase_gives_the_url_without_a_trailing_slash_and_the_key(
    monkeypatch, outside_local_mode
):
    monkeypatch.setenv("SUPABASE_URL", "https://abcd.supabase.co/")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", " sb_publishable_x ")
    assert settings.supabase() == ("https://abcd.supabase.co", "sb_publishable_x")


@pytest.mark.parametrize(
    ("missing", "message"),
    [
        ("SUPABASE_URL", "SUPABASE_URL isn't set. Put it in .env, or run npm run dev:local."),
        (
            "SUPABASE_PUBLISHABLE_KEY",
            "SUPABASE_PUBLISHABLE_KEY isn't set. Put it in .env, or run npm run dev:local.",
        ),
    ],
)
def test_supabase_needs_both_settings(monkeypatch, outside_local_mode, missing, message):
    monkeypatch.setenv("SUPABASE_URL", "https://abcd.supabase.co")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x")
    monkeypatch.setenv(missing, " ")
    with pytest.raises(MissingSetting) as caught:
        settings.supabase()
    assert str(caught.value) == message


@pytest.mark.parametrize(
    ("user", "host"),
    [
        ("postgres.abcdefghij", "aws-0-eu-central-1.pooler.supabase.com"),
        ("Postgres.ABCDEFGHIJ", "aws-0-eu-central-1.pooler.supabase.com"),
        ("postgres", "db.abcdefghij.supabase.co"),
    ],
)
def test_project_ref_comes_from_the_pooler_user_or_the_direct_host(monkeypatch, user, host):
    monkeypatch.setenv("SUPABASE_URL", "https://abcdefghij.supabase.co/")
    assert settings.project_ref(user, host) == "abcdefghij"


@pytest.mark.parametrize(
    ("user", "host"),
    [
        ("u", "203.0.113.1"),
        ("postgres", "aws-0-eu-central-1.pooler.supabase.com"),
        ("postgres.", "db.example.com"),
        ("postgres", "db.a.b.supabase.co"),
        (None, None),
    ],
)
def test_project_ref_refuses_a_database_that_names_no_project(monkeypatch, user, host):
    monkeypatch.setenv("SUPABASE_URL", "https://abcdefghij.supabase.co")
    with pytest.raises(WrongProject, match="DATABASE_URL names no Supabase project"):
        settings.project_ref(user, host)


@pytest.mark.parametrize("api", ["https://otherproject.supabase.co", "https://203.0.113.1"])
def test_project_ref_refuses_a_database_in_another_project_than_supabase_url(monkeypatch, api):
    monkeypatch.setenv("SUPABASE_URL", api)
    with pytest.raises(
        WrongProject, match="DATABASE_URL is in project abcdefghij, but SUPABASE_URL"
    ):
        settings.project_ref("postgres.abcdefghij", "aws-0-eu-central-1.pooler.supabase.com")


def test_project_ref_needs_supabase_url(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    with pytest.raises(MissingSetting):
        settings.project_ref("postgres.abcdefghij", "aws-0-eu-central-1.pooler.supabase.com")


def test_today_comes_from_ordo_today(monkeypatch):
    monkeypatch.setenv("ORDO_TODAY", "2025-03-04")
    assert settings.today() == date(2025, 3, 4)
    assert settings.now().date() == date(2025, 3, 4)


def _clear_openrouter(monkeypatch):
    for name in ("OPENROUTER_API_KEY", "OPENROUTER_MODEL", "OPENROUTER_BASE_URL"):
        monkeypatch.delenv(name, raising=False)


@pytest.mark.parametrize("key", [None, "", "  "])
def test_openrouter_is_off_without_a_key(monkeypatch, key):
    _clear_openrouter(monkeypatch)
    if key is not None:
        monkeypatch.setenv("OPENROUTER_API_KEY", key)
    assert settings.openrouter() is None


def test_openrouter_defaults_outside_test_mode(monkeypatch, outside_local_mode):
    _clear_openrouter(monkeypatch)
    monkeypatch.setenv("OPENROUTER_API_KEY", " sk-test ")
    assert settings.openrouter() == settings.OpenRouter(
        key="sk-test", model="openrouter/free", base_url="https://openrouter.ai/api/v1"
    )


def test_openrouter_takes_the_model_and_the_address(monkeypatch, outside_local_mode):
    _clear_openrouter(monkeypatch)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-test")
    monkeypatch.setenv("OPENROUTER_MODEL", "some/model:free")
    monkeypatch.setenv("OPENROUTER_BASE_URL", "https://example.com/v1/")
    config = settings.openrouter()
    assert config is not None
    assert (config.model, config.base_url) == ("some/model:free", "https://example.com/v1")


@pytest.mark.parametrize(
    "url", [None, "https://openrouter.ai/api/v1", "http://127.0.0.1.example.com:8002", "nonsense"]
)
def test_test_mode_refuses_an_openrouter_address_off_this_computer(monkeypatch, url):
    _clear_openrouter(monkeypatch)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-test")
    if url is not None:
        monkeypatch.setenv("OPENROUTER_BASE_URL", url)
    with pytest.raises(UnsafeOpenRouter):
        settings.openrouter()


@pytest.mark.parametrize("url", ["http://127.0.0.1:8002", "http://localhost:8002"])
def test_test_mode_accepts_an_openrouter_address_on_this_computer(monkeypatch, url):
    _clear_openrouter(monkeypatch)
    monkeypatch.setenv("OPENROUTER_API_KEY", "e2e-fake-key")
    monkeypatch.setenv("OPENROUTER_BASE_URL", url)
    config = settings.openrouter()
    assert config is not None
    assert config.base_url == url
