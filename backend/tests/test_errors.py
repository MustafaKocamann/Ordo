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


# --- Every message the API can send is listed in shared/cases.json, so the frontend can translate it.

import ast  # noqa: E402
import json  # noqa: E402
from pathlib import Path  # noqa: E402

from ordo import settings  # noqa: E402
from ordo.crm import contacts, organizations  # noqa: E402

CASES = json.loads((settings.ROOT / "shared" / "cases.json").read_text(encoding="utf-8"))
KNOWN = set(CASES["server_messages"]) | {r["message"] for r in CASES["rules"] if r.get("message")}


def test_server_messages_match_shared_cases():
    for what in ("deal", "contact", "organization", "activity"):
        assert errors.not_found(what).message in CASES["server_messages"]
    assert errors.CHECK_FIELDS in CASES["server_messages"]
    assert errors.read_only().message in CASES["server_messages"]
    assert organizations.NAME_TAKEN in CASES["server_messages"]
    assert contacts.EMAIL_TAKEN in CASES["server_messages"]


def _messages_in(path: Path) -> set[str]:
    """Literal messages given to ValueError, required() or conflict(), and the constants they name."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    constants = {
        t.id: n.value.value
        for n in tree.body
        if isinstance(n, ast.Assign) and isinstance(n.value, ast.Constant) and isinstance(n.value.value, str)
        for t in n.targets
        if isinstance(t, ast.Name)
    }
    found: set[str] = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        name = node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, "id", "")
        if name not in ("ValueError", "required", "conflict"):
            continue
        arg = node.args[-1] if node.args else None
        if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
            found.add(arg.value)
        elif isinstance(arg, ast.Name) and arg.id in constants:
            found.add(constants[arg.id])
    return found


def test_every_message_the_api_can_send_is_in_shared_cases():
    sources = (settings.ROOT / "backend" / "ordo").rglob("*.py")
    missing = {m for path in sources for m in _messages_in(path)} - KNOWN
    assert missing == set()
