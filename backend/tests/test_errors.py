import psycopg.errors
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, field_validator
from sqlalchemy.exc import DataError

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

    @app.get("/too-big/{n}")
    def too_big(n: int):
        # What sqlite3 raises for a number past 2**63 - 1, and another OverflowError.
        raise OverflowError(errors.DATABASE_INTEGER if n else "math range error")

    @app.get("/postgres-too-big/{n}")
    def postgres_too_big(n: int):
        # What psycopg raises, wrapped by SQLAlchemy, for a number its ::INTEGER bind can't hold,
        # and another numeric error (a different message) that must stay a bug.
        message = "integer out of range" if n else "value overflows numeric format"
        raise DataError("SELECT 1", {}, psycopg.errors.NumericValueOutOfRange(message))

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


def test_a_number_the_database_cannot_hold_is_a_record_that_is_not_there():
    r = make_client().get("/too-big/1")
    assert r.status_code == 404
    e = shape(r)
    assert (e["code"], e["message"]) == ("not_found", "Not found.")


def test_postgres_says_a_number_past_its_integer_is_a_record_that_is_not_there():
    r = make_client().get("/postgres-too-big/1")
    assert r.status_code == 404
    e = shape(r)
    assert (e["code"], e["message"]) == ("not_found", "Not found.")


def test_another_postgres_data_error_is_still_a_server_error():
    r = make_client().get("/postgres-too-big/0")
    assert r.status_code == 500
    assert shape(r)["code"] == "server_error"


def test_another_overflow_reaches_the_server_not_just_a_response():
    # Re-raised after the 500 is sent, as any unexpected error is, so a test client shows it.
    app = FastAPI()
    errors.install(app)

    @app.get("/float")
    def to_float():
        raise OverflowError("int too large to convert to float")

    with pytest.raises(OverflowError):
        TestClient(app).get("/float")


def test_another_overflow_is_still_a_server_error():
    r = make_client().get("/too-big/0")
    assert r.status_code == 500
    assert shape(r)["code"] == "server_error"


# --- Every message the API can send is listed in shared/cases.json, so the frontend can translate it.

import ast
import json
from pathlib import Path

from ordo import settings
from ordo.billing import bills, documents, invoices, quotes
from ordo.crm import contacts, organizations, products

CASES = json.loads((settings.ROOT / "shared" / "cases.json").read_text(encoding="utf-8"))
KNOWN = set(CASES["server_messages"]) | {r["message"] for r in CASES["rules"] if r.get("message")}


def test_server_messages_match_shared_cases():
    for what in ("deal", "contact", "organization", "product", "activity"):
        assert errors.not_found(what).message in CASES["server_messages"]
    assert errors.CHECK_FIELDS in CASES["server_messages"]
    assert errors.read_only().message in CASES["server_messages"]
    assert organizations.NAME_TAKEN in CASES["server_messages"]
    assert contacts.EMAIL_TAKEN in CASES["server_messages"]
    assert products.NAME_TAKEN in CASES["server_messages"]
    for what in ("quote", "invoice", "bill"):
        assert errors.not_found(what).message in CASES["server_messages"]


def test_the_billing_status_messages_are_in_shared_cases():
    """They reach ApiError through require_status, which the scan below can't follow."""
    for message in (
        documents.NOT_AT_ORG,
        documents.LOCKED,
        documents.SEND_DRAFTS_ONLY,
        quotes.ACCEPT_SENT_ONLY,
        quotes.DECLINE_OPEN_ONLY,
        quotes.INVOICE_ACCEPTED_ONLY,
        quotes.ALREADY_INVOICED,
        invoices.PAY_SENT_ONLY,
        invoices.UNPAY_PAID_ONLY,
        bills.ALREADY_PAID,
        bills.NOT_PAID,
        bills.NUMBER_TAKEN,
    ):
        assert message in CASES["server_messages"]


def test_the_two_401_messages_are_in_shared_cases():
    assert (errors.unauthorized().status, errors.unauthorized().code) == (401, "unauthorized")
    assert (errors.wrong_password().status, errors.wrong_password().code) == (401, "wrong_password")
    assert errors.unauthorized().message == "Sign in to continue."
    assert errors.wrong_password().message == "Wrong email or password."
    assert errors.unauthorized().message in CASES["server_messages"]
    assert errors.wrong_password().message in CASES["server_messages"]


def _messages_in(path: Path) -> set[str]:
    """Messages given to ValueError, required(), conflict(), the field messages in invalid({...}), and
    the messages given to ApiError() or _body(); literals and the constants they name."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    constants = {
        t.id: n.value.value
        for n in tree.body
        if isinstance(n, ast.Assign)
        and isinstance(n.value, ast.Constant)
        and isinstance(n.value.value, str)
        for t in n.targets
        if isinstance(t, ast.Name)
    }

    def text(arg) -> str | None:
        if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
            return arg.value
        if isinstance(arg, ast.Name):
            return constants.get(arg.id)
        return None

    found: set[str] = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        name = (
            node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, "id", "")
        )
        if name in ("ValueError", "required", "conflict"):
            candidates = node.args[-1:]
        elif name == "invalid":
            candidates = [v for a in node.args if isinstance(a, ast.Dict) for v in a.values]
        elif name in ("ApiError", "_body"):
            candidates = node.args  # the status and code are skipped below: a message has a space
        else:
            continue
        found |= {m for m in map(text, candidates) if m and " " in m}
    return found


def test_every_message_the_api_can_send_is_in_shared_cases():
    sources = (settings.ROOT / "backend" / "ordo").rglob("*.py")
    missing = {m for path in sources for m in _messages_in(path)} - KNOWN
    assert missing == set()
