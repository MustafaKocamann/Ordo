"""Companies: setting one up, its profile, its members, and the company of each request
(docs/specs/companies.md)."""

import re

import pytest
from sqlalchemy import func, select

from conftest import CASES, api_rules
from ordo import auth, companies, db
from ordo.accounting import journal
from ordo.accounting.tables import journal_entries
from ordo.main import app

LALE = auth.LALE
LALE_EMAIL = "lale@ordo.local"

# The routes a person with no company can still reach: health, signing in, and setting one up.
OPEN_TO_ANYONE = re.compile(r"^/api/(health|local/sign-in|company(/.*)?)$")


def _company_of(user_id: str) -> int | None:
    with db.engine().connect() as conn:
        return conn.execute(
            select(companies.memberships.c.company_id).where(
                companies.memberships.c.user_id == user_id
            )
        ).scalar_one_or_none()


@pytest.fixture
def lale(empty_client, as_user):
    """A second client on empty_client's app, signed in as Lale, who belongs to no company."""
    from fastapi.testclient import TestClient

    with TestClient(empty_client.app) as c:
        yield as_user(c, LALE.id)


# --- Setting one up


def test_someone_with_no_company_reads_null(lale):
    r = lale.get("/api/company")
    assert r.status_code == 200, r.text
    assert r.json() == {"company": None}


def test_setting_up_a_company(lale):
    r = lale.post("/api/company", json={"name": "  Kaya Tekstil  ", "tax_number": "123 456 7890"})
    assert r.status_code == 201, r.text
    made = r.json()
    assert made["name"] == "Kaya Tekstil"
    assert made["tax_number"] == "1234567890"
    assert lale.get("/api/company").json() == {"company": made}
    assert _company_of(LALE.id) == made["id"]
    assert lale.get("/api/organizations").status_code == 200


def test_setting_up_a_second_time_is_409(lale):
    assert lale.post("/api/company", json={"name": "Kaya Tekstil"}).status_code == 201
    r = lale.post("/api/company", json={"name": "Another"})
    assert r.status_code == 409, r.text
    assert r.json()["error"]["message"] == companies.ALREADY_IN_ONE


def test_a_member_setting_one_up_is_409(empty_client):
    r = empty_client.post("/api/company", json={"name": "Another"})
    assert r.status_code == 409, r.text
    assert r.json()["error"]["message"] == companies.ALREADY_IN_ONE


def test_setting_up_when_already_added_claims_the_membership(empty_client, lale):
    assert empty_client.post("/api/company/members", json={"email": LALE_EMAIL}).status_code == 201
    r = lale.post("/api/company", json={"name": "Kaya Tekstil"})
    assert r.status_code == 409, r.text
    assert r.json()["error"]["message"] == companies.ALREADY_IN_ONE
    assert lale.get("/api/company").json()["company"]["id"] == _company_of(auth.AYSE.id)


def test_a_new_company_s_books_are_open_and_never_posted_twice(lale):
    assert lale.post("/api/company", json={"name": "Kaya Tekstil"}).status_code == 201
    org = lale.post("/api/organizations", json={"name": "Buyer"}).json()
    body = {
        "organization_id": org["id"],
        "issue_date": "2026-11-18",
        "due_date": "2026-12-18",
        "lines": [{"description": "Cloth", "quantity": 1, "unit_price_cents": 10000}],
    }
    invoice = lale.post("/api/invoices", json=body).json()
    assert lale.post(f"/api/invoices/{invoice['id']}/send").status_code == 200

    def entries() -> int:
        with db.engine().connect() as conn:
            return conn.execute(select(func.count()).select_from(journal_entries)).scalar_one()

    before = entries()
    with db.write() as conn:
        assert journal.open_books_if_new(conn) is False
    assert entries() == before


# --- The profile


def test_editing_the_profile(empty_client):
    profile = {
        "name": "Ordo Test",
        "address": "Atatürk Cad. 5\nKadıköy, İstanbul",
        "tax_office": "Kadıköy",
        "tax_number": "12345678901",
        "phone": "+90 216 555 01 02",
        "email": "hello@ordo.example",
        "website": "ordo.example",
    }
    r = empty_client.put("/api/company", json=profile)
    assert r.status_code == 200, r.text
    assert r.json() == {
        **profile,
        "id": r.json()["id"],
        "website": "https://ordo.example",
    }
    assert empty_client.get("/api/company").json()["company"] == r.json()


def test_blank_fields_are_kept_empty(empty_client):
    r = empty_client.put("/api/company", json={"name": "Ordo Test", "phone": "  ", "email": ""})
    assert r.status_code == 200, r.text
    assert (r.json()["phone"], r.json()["email"], r.json()["address"]) == (None, None, None)


@pytest.mark.parametrize("case", api_rules("company"), ids=lambda c: f"{c['field']}={c['api']!r}")
def test_profile_rules_from_cases(empty_client, case):
    body = {**CASES["bases"]["company"]["api"], case["field"]: case["api"]}
    r = empty_client.put("/api/company", json=body)
    if case["message"] is None:
        assert r.status_code == 200, r.text
    else:
        assert r.status_code == 422, r.text
        assert r.json()["error"]["fields"].get(case["field"]) == case["message"], r.text


@pytest.mark.parametrize("case", api_rules("member"), ids=lambda c: f"{c['field']}={c['api']!r}")
def test_member_rules_from_cases(empty_client, case):
    r = empty_client.post("/api/company/members", json={case["field"]: case["api"]})
    if case["message"] is None:
        assert r.status_code == 201, r.text
    else:
        assert r.status_code == 422, r.text
        assert r.json()["error"]["fields"].get(case["field"]) == case["message"], r.text


def test_setting_up_checks_the_same_rules(lale):
    r = lale.post("/api/company", json={"name": " ", "website": "not a site"})
    assert r.status_code == 422, r.text
    assert set(r.json()["error"]["fields"]) == {"name", "website"}
    assert lale.get("/api/company").json() == {"company": None}


# --- Members


def _members(client) -> list[dict]:
    r = client.get("/api/company/members")
    assert r.status_code == 200, r.text
    return r.json()


def test_the_members_list(empty_client):
    assert _members(empty_client) == [
        {"id": 1, "email": "ayse@ordo.local", "name": "Ayşe Demir", "joined": True, "is_you": True},
        {"id": 2, "email": "sam@ordo.local", "name": None, "joined": False, "is_you": False},
    ]


def test_adding_a_member_and_their_next_request_joins_them(empty_client, lale):
    r = empty_client.post("/api/company/members", json={"email": "  Lale@Ordo.Local "})
    assert r.status_code == 201, r.text
    assert r.json() == {
        "id": r.json()["id"],
        "email": LALE_EMAIL,
        "name": None,
        "joined": False,
        "is_you": False,
    }
    assert lale.get("/api/organizations").status_code == 200
    assert _company_of(LALE.id) == _company_of(auth.AYSE.id)
    joined = next(m for m in _members(empty_client) if m["email"] == LALE_EMAIL)
    assert (joined["name"], joined["joined"]) == ("Lale Kaya", True)


def test_adding_someone_twice_is_409(empty_client):
    r = empty_client.post("/api/company/members", json={"email": "SAM@ordo.local"})
    assert r.status_code == 409, r.text
    assert r.json()["error"]["fields"] == {"email": companies.MEMBER_TAKEN}


def test_adding_someone_in_another_company_is_409(empty_client, lale):
    assert lale.post("/api/company", json={"name": "Kaya Tekstil"}).status_code == 201
    r = empty_client.post("/api/company/members", json={"email": LALE_EMAIL})
    assert r.status_code == 409, r.text
    assert r.json()["error"]["fields"] == {"email": companies.MEMBER_TAKEN}
    assert _company_of(LALE.id) != _company_of(auth.AYSE.id)


def test_a_removed_member_is_refused_at_their_next_request(empty_client, as_user):
    from fastapi.testclient import TestClient

    with TestClient(empty_client.app) as sam:
        as_user(sam, auth.SAM.id)
        assert sam.get("/api/organizations").status_code == 200
        member = next(m for m in _members(empty_client) if m["email"] == "sam@ordo.local")
        r = empty_client.delete(f"/api/company/members/{member['id']}")
        assert r.status_code == 204, r.text
        r = sam.get("/api/organizations")
        assert r.status_code == 403, r.text
        assert r.json()["error"] == {
            "code": "no_company",
            "message": companies.NO_COMPANY,
            "fields": {},
        }
        assert sam.get("/api/company").json() == {"company": None}
    assert [m["email"] for m in _members(empty_client)] == ["ayse@ordo.local"]


def test_you_can_t_remove_yourself(empty_client):
    me = next(m for m in _members(empty_client) if m["is_you"])
    r = empty_client.delete(f"/api/company/members/{me['id']}")
    assert r.status_code == 422, r.text
    assert r.json()["error"]["message"] == companies.NOT_YOURSELF
    assert len(_members(empty_client)) == 2


def test_another_company_s_member_is_404(empty_client, lale):
    assert lale.post("/api/company", json={"name": "Kaya Tekstil"}).status_code == 201
    theirs = _members(lale)[0]
    r = empty_client.delete(f"/api/company/members/{theirs['id']}")
    assert r.status_code == 404, r.text
    assert r.json()["error"]["code"] == "not_found"
    assert _members(lale) == [theirs]
    assert all(m["id"] != theirs["id"] for m in _members(empty_client))


def test_a_missing_member_is_404(empty_client):
    assert empty_client.delete("/api/company/members/999").status_code == 404


def test_the_members_routes_need_a_company(lale):
    assert lale.get("/api/company/members").status_code == 403
    assert lale.post("/api/company/members", json={"email": "x@ordo.local"}).status_code == 403
    assert lale.put("/api/company", json={"name": "Kaya"}).status_code == 403


# --- No company, no records


def _closed_routes() -> list[tuple[str, str]]:
    """Every method and path under /api but the ones open to anyone, from the OpenAPI schema,
    which lists every route the app has."""
    return [
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        if path.startswith("/api") and not OPEN_TO_ANYONE.match(path)
        for method in operations
    ]


def test_the_closed_routes_cover_the_four_areas():
    paths = {path for _, path in _closed_routes()}
    for prefix in ("/api/organizations", "/api/invoices", "/api/accounting/", "/api/copilot"):
        assert any(p.startswith(prefix) for p in paths), prefix
    assert len(paths) > 30


@pytest.mark.parametrize(("method", "path"), _closed_routes())
def test_no_company_is_403_on_every_closed_route(lale, method, path):
    url = re.sub(r"\{(\w+)\}", "1", path)
    r = lale.request(method, url, json={})
    assert r.status_code == 403, f"{method} {path}: {r.status_code} {r.text}"
    assert r.json()["error"]["code"] == "no_company"
