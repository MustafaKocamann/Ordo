"""The app: every API route behind sign-in, the open health check, the first start, and the
built frontend served from the same address."""

import re
import shutil
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from ordo import db, main, settings
from ordo.crm import tables

OPEN_ROUTES = {("GET", "/api/health"), ("POST", "/api/local/sign-in")}
INDEX = "<!doctype html><title>Ordo</title>"
SCRIPT = "console.log('ordo');"


@pytest.fixture
def folder():
    """A fresh folder in the system temp folder. (pytest's tmp_path can't be used here.)"""
    path = Path(tempfile.mkdtemp(prefix="ordo-test-dir-"))
    yield path
    shutil.rmtree(path, ignore_errors=True)


def _api_routes(app) -> list[tuple[str, str]]:
    """Every API route as (method, path), from the OpenAPI schema, which lists all of them."""
    return [
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        if path.startswith("/api")
        for method in operations
    ]


PROTECTED = [route for route in _api_routes(main.app) if route not in OPEN_ROUTES]


@pytest.fixture(scope="module")
def no_token():
    """A client sending no token. It never reaches the data, so it needs no fresh database."""
    with TestClient(main.app) as c:
        yield c


def test_the_api_has_routes_behind_sign_in():
    assert len(PROTECTED) > 10


@pytest.mark.parametrize(("method", "path"), PROTECTED, ids=[f"{m} {p}" for m, p in PROTECTED])
def test_every_api_route_but_health_and_sign_in_needs_a_token(no_token, method, path):
    url = re.sub(r"\{[^}]+\}", "1", path)
    r = no_token.request(method, url, json={})
    assert r.status_code == 401, r.text
    assert r.json()["error"]["code"] == "unauthorized"


def test_a_token_that_does_not_pass_is_refused(no_token):
    r = no_token.get("/api/organizations", headers={"Authorization": "Bearer not-a-token"})
    assert r.status_code == 401
    assert r.json()["error"]["message"] == "Sign in to continue."


def test_signed_in_the_crm_routes_answer(client):
    assert client.get("/api/organizations").status_code == 200


def test_health_is_open_and_names_local_sign_in(no_token):
    r = no_token.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"ok": True, "today": "2026-11-18", "auth": {"mode": "local"}}


def test_health_names_supabase_sign_in(no_token, monkeypatch):
    monkeypatch.setenv("ORDO_ENV", "")
    monkeypatch.delenv("ORDO_LOCAL", raising=False)
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setenv("SUPABASE_URL", "https://ordo-test.supabase.invalid/")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    auth = no_token.get("/api/health").json()["auth"]
    assert auth == {
        "mode": "supabase",
        "url": "https://ordo-test.supabase.invalid",
        "key": "sb_publishable_test",
    }


def test_the_first_start_runs_after_the_schema_is_made(folder, monkeypatch):
    fresh = folder / "ordo-test-fresh.db"
    eng = db.make_engine(f"sqlite:///{fresh}")
    monkeypatch.setattr(db, "_engine", eng)
    try:
        with TestClient(main.create_app(frontend=folder / "no-build")):
            pass
        with eng.connect() as conn:
            assert db.is_initialized(conn)
            assert conn.execute(select(func.count()).select_from(tables.organizations)).scalar()
    finally:
        eng.dispose()


def test_a_missing_sign_in_setting_stops_the_start_before_the_database(folder, monkeypatch):
    monkeypatch.setenv("ORDO_ENV", "")
    monkeypatch.delenv("ORDO_LOCAL", raising=False)
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setenv("SUPABASE_URL", "https://ordo-test.supabase.invalid")
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.setenv("DATABASE_URL", "postgresql://postgres.ordotest@db.invalid:5432/postgres")
    touched = []
    monkeypatch.setattr(db, "engine", lambda: touched.append("engine"))
    monkeypatch.setattr(db, "upgrade", lambda *a: touched.append("upgrade"))
    monkeypatch.setattr(db, "ensure_initialized", lambda *a: touched.append("first start"))
    app = main.create_app(frontend=folder / "no-build")
    with pytest.raises(settings.MissingSetting, match="SUPABASE_PUBLISHABLE_KEY"), TestClient(app):
        pass
    assert touched == []


@pytest.fixture(scope="module")
def built():
    """A client on an app serving a small built frontend."""
    dist = Path(tempfile.mkdtemp(prefix="ordo-test-dir-")) / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text(INDEX, encoding="utf-8")
    (dist / "assets" / "index-abc123.js").write_text(SCRIPT, encoding="utf-8")
    yield TestClient(main.create_app(frontend=dist))
    shutil.rmtree(dist.parent, ignore_errors=True)


# FastAPI's own pages, which Ordo turns off: they'd be open without signing in, and load a CDN.
FASTAPI_PAGES = ["/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"]


@pytest.mark.parametrize(
    "path", ["/", "/deals/12", "/pipeline", "/nowhere/at/all", "/apiary", *FASTAPI_PAGES]
)
def test_a_deep_link_serves_the_app(built, path):
    r = built.get(path)
    assert r.status_code == 200
    assert r.text == INDEX
    assert r.headers["content-type"].startswith("text/html")


def test_the_built_files_are_served(built):
    r = built.get("/assets/index-abc123.js")
    assert r.status_code == 200
    assert r.text == SCRIPT
    assert "javascript" in r.headers["content-type"]


def test_a_missing_built_file_is_not_the_app(built):
    r = built.get("/assets/gone.js")
    assert r.status_code == 404
    assert r.text != INDEX


@pytest.mark.parametrize("path", ["/api", "/api/nope", "/api/deals/1/nothing"])
def test_an_unknown_api_path_is_the_json_404(built, path):
    r = built.get(path)
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(("method", "path"), [("POST", "/api/nope"), ("DELETE", "/api/deals/1/x")])
def test_an_unknown_api_path_is_the_json_404_whatever_the_method(built, method, path):
    r = built.request(method, path)
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"


def test_a_known_api_path_with_the_wrong_method_is_still_405(built):
    assert built.put("/api/health").status_code == 405


def test_a_deep_link_answers_head(built):
    r = built.head("/deals/12")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/html")


def test_the_api_still_answers_with_a_built_frontend(built):
    assert built.get("/api/health").json()["auth"] == {"mode": "local"}
    assert built.get("/api/organizations").status_code == 401


def test_without_a_built_frontend_there_is_no_catch_all(folder):
    c = TestClient(main.create_app(frontend=folder / "no-build"))
    r = c.get("/deals/12")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"
    assert c.get("/assets/index.js").status_code == 404


@pytest.mark.parametrize("path", FASTAPI_PAGES)
def test_without_a_built_frontend_fastapi_pages_are_not_there(folder, path):
    r = TestClient(main.create_app(frontend=folder / "no-build")).get(path)
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"
    assert "cdn" not in r.text


def test_a_build_without_assets_still_starts_and_serves_the_app(folder):
    (folder / "index.html").write_text(INDEX, encoding="utf-8")
    c = TestClient(main.create_app(frontend=folder))
    assert c.get("/deals/12").text == INDEX
    assert c.get("/assets/index.js").status_code == 404
