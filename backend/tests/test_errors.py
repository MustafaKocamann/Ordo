from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, field_validator

from ordo import errors


class Thing(BaseModel):
    name: str = ""
    count: int = 0

    @field_validator("name")
    @classmethod
    def name_required(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Enter a name")
        return v


def make_client() -> TestClient:
    app = FastAPI()
    errors.install(app)

    @app.post("/things")
    def create(thing: Thing):
        return thing

    @app.get("/conflict")
    def conflict():
        raise errors.conflict("name", "An organization with this name already exists")

    @app.get("/missing")
    def missing():
        raise errors.not_found("deal")

    @app.get("/read-only")
    def read_only():
        raise errors.read_only()

    @app.get("/boom")
    def boom():
        raise RuntimeError("secret internals at line 42")

    return TestClient(app, raise_server_exceptions=False)


def shape(r):
    body = r.json()
    assert set(body) == {"error"}
    assert set(body["error"]) == {"code", "message", "fields"}
    return body["error"]


def test_validation_error_shape_uses_rule_message():
    r = make_client().post("/things", json={"name": "  "})
    assert r.status_code == 422
    e = shape(r)
    assert e["code"] == "validation_error"
    assert e["message"] == "Check the highlighted fields."
    assert e["fields"] == {"name": "Enter a name"}


def test_wrong_type_gets_a_field_message():
    r = make_client().post("/things", json={"name": "x", "count": "lots"})
    assert r.status_code == 422
    assert shape(r)["fields"]["count"]


def test_conflict_404_and_403():
    c = make_client()
    r = c.get("/conflict")
    assert r.status_code == 409 and shape(r)["code"] == "conflict"
    assert shape(r)["fields"] == {"name": "An organization with this name already exists"}
    r = c.get("/missing")
    assert r.status_code == 404 and shape(r)["code"] == "not_found"
    r = c.get("/read-only")
    assert r.status_code == 403 and shape(r)["code"] == "read_only"
    r = c.get("/no-such-route")
    assert r.status_code == 404 and shape(r)["code"] == "not_found"


def test_server_error_hides_details():
    r = make_client().get("/boom")
    assert r.status_code == 500
    e = shape(r)
    assert e["code"] == "server_error"
    assert "secret" not in r.text and "line 42" not in r.text and "Traceback" not in r.text
