import tempfile
from datetime import date
from pathlib import Path

import pytest

from ordo import settings
from ordo.settings import UnsafeDatabase, check_db_path

TEMP = Path(tempfile.gettempdir())


def test_guard_refuses_real_database():
    with pytest.raises(UnsafeDatabase):
        check_db_path(settings.REAL_DB, env="test")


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
    assert check_db_path(settings.REAL_DB, env="") == settings.REAL_DB


def test_test_env_without_path_is_refused(monkeypatch):
    monkeypatch.delenv("ORDO_DB_PATH")
    with pytest.raises(UnsafeDatabase):
        settings.db_path()


def test_guard_runs_before_the_engine_opens_anything(monkeypatch):
    from ordo import db

    monkeypatch.setenv("ORDO_DB_PATH", str(settings.REAL_DB))
    before = settings.REAL_DB.exists() and settings.REAL_DB.stat().st_mtime
    with pytest.raises(UnsafeDatabase):
        db.make_engine(settings.db_path())
    assert (settings.REAL_DB.exists() and settings.REAL_DB.stat().st_mtime) == before


def test_today_comes_from_ordo_today(monkeypatch):
    monkeypatch.setenv("ORDO_TODAY", "2025-03-04")
    assert settings.today() == date(2025, 3, 4)
    assert settings.now().date() == date(2025, 3, 4)
