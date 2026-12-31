"""A number past the database's integer, sent where a route takes an id, is never a 500.

SQLite refuses a Python int past 2**63 - 1 with an OverflowError, which no route catches, so
`GET /api/invoices/99999999999999999999` answered 500 on about 40 routes. One handler in
errors.py answers it as a record that isn't there. The routes come from the app's OpenAPI schema,
so a route added later is tried too; the ones that already bound their ids (`le=MAX_ID`) answer
422 before they reach the database, and both answers are fine.
"""

import copy

import pytest
from fastapi.testclient import TestClient
from test_company_isolation import QUERY_BASE, _fill, _link_fields, _paths, _sample_ids, bodies

HUGE = 10**20
WELCOME = (404, 422)
# The rest of a query string the route needs to read the one number under test, rather than refuse
# it for a missing field: the Journal wants an id with its kind (the number under test replaces it).
BASE = {**QUERY_BASE, "/api/accounting/journal": {"kind": "invoice", "id": 1}}


def _integer(param: dict) -> bool:
    schema = param["schema"]
    return "integer" in [schema.get("type"), *(o.get("type") for o in schema.get("anyOf", []))]


def _id_parameters() -> list[tuple[str, str, str, str]]:
    """(method, path, where, name) for every integer a path or query string carries."""
    return [
        (method.upper(), path, param["in"], param["name"])
        for path, ops in _paths().items()
        for method, op in ops.items()
        for param in op.get("parameters", [])
        if param["in"] in ("path", "query") and _integer(param)
    ]


@pytest.fixture
def api(client):
    """The signed-in client, answering an error as a 500 response, not by raising it."""
    with TestClient(client.app, raise_server_exceptions=False, headers=client.headers) as c:
        yield c


def _ids_with_a_draft(api) -> dict:
    """The sample's ids, with an invoice that can still be changed, so a write reaches its links."""
    ids = _sample_ids(api)
    draft = next(i for i in api.get("/api/invoices").json() if i["status"] == "draft")
    return {**ids, "invoice_id": draft["id"]}


def _answered_without_a_crash(r, what: str) -> None:
    assert r.status_code in WELCOME, f"{what}: {r.status_code} {r.text}"
    assert set(r.json()["error"]) == {"code", "message", "fields"}


def test_the_integer_parameters_are_found():
    found = _id_parameters()
    assert len(found) >= 50
    assert {("GET", "/api/invoices/{invoice_id}", "path", "invoice_id")} <= set(found)
    assert {("GET", "/api/activities", "query", "deal_id")} <= set(found)


@pytest.mark.parametrize(("method", "path", "where", "name"), _id_parameters())
def test_a_huge_number_in_a_parameter_is_not_a_500(api, method, path, where, name):
    ids = _ids_with_a_draft(api)
    url = _fill(path, {**ids, name: HUGE} if where == "path" else ids)
    params = {**BASE.get(path, {}), **({name: HUGE} if where == "query" else {})}
    body = bodies(ids, ids).get(path)
    r = api.request(method, url, params=params, json=body)
    _answered_without_a_crash(r, f"{method} {path} {name}")


@pytest.mark.parametrize(
    "path", ["/api/accounting/journal", "/api/accounting/accounts/cash/ledger"]
)
def test_a_huge_offset_is_a_422_not_a_missing_record(api, path):
    """An offset isn't an id: no record is missing, the page is out of range."""
    r = api.get(path, params={**BASE.get(path, {}), "offset": HUGE})
    assert r.status_code == 422, f"{path}: {r.status_code} {r.text}"
    assert set(r.json()["error"]["fields"]) == {"offset"}


@pytest.mark.parametrize(
    ("method", "path", "field"), [f for f in _link_fields() if not f[2].startswith("?")]
)
def test_a_huge_number_in_a_body_link_is_not_a_500(api, method, path, field):
    ids = _ids_with_a_draft(api)
    body = copy.deepcopy(bodies(ids, ids)[path])
    if field.startswith("lines."):
        body["lines"][0][field.removeprefix("lines.")] = HUGE
    else:
        body[field] = HUGE
    r = api.request(method, _fill(path, ids), json=body)
    _answered_without_a_crash(r, f"{method} {path} {field}")
