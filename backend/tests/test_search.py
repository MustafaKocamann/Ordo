import pytest

from conftest import CASES
from ordo.crm.search import fold


@pytest.mark.parametrize("case", CASES["fold"], ids=lambda c: c["text"])
def test_fold_cases(case):
    assert fold(case["text"]) == case["folded"]


def _names(found: list[dict]) -> list[str]:
    return [hit["name"] for hit in found]


def test_finds_each_kind_by_part_of_its_name_in_any_case(empty_client):
    org = empty_client.post(
        "/api/organizations", json={"name": "Harbor Metals", "industry": "Metalwork"}
    ).json()
    contact = empty_client.post(
        "/api/contacts", json={"name": "Rosa Harbinger", "organization_id": org["id"]}
    ).json()
    deal = empty_client.post(
        "/api/deals",
        json={
            "name": "Harbour order",
            "organization_id": org["id"],
            "stage": "new",
            "value_cents": 1000,
            "probability": 10,
            "close_date": "2026-12-01",
        },
    ).json()
    empty_client.post("/api/organizations", json={"name": "Elsewhere"})

    r = empty_client.get("/api/search", params={"q": "HARB"})
    assert r.status_code == 200
    assert r.json() == {
        "organizations": [{"id": org["id"], "name": "Harbor Metals", "hint": "Metalwork"}],
        "contacts": [{"id": contact["id"], "name": "Rosa Harbinger", "hint": "Harbor Metals"}],
        "deals": [{"id": deal["id"], "name": "Harbour order", "hint": "Harbor Metals"}],
    }


def test_finds_without_letter_marks_or_the_turkish_i(empty_client):
    empty_client.post("/api/organizations", json={"name": "Çelik Yapı"})
    for query in ("celik", "ÇELİK", "yapi", "YAPI"):
        found = empty_client.get("/api/search", params={"q": query}).json()
        assert _names(found["organizations"]) == ["Çelik Yapı"], query


def test_a_contact_without_an_organization_has_no_hint(empty_client):
    empty_client.post("/api/contacts", json={"name": "Lone Wolf"})
    found = empty_client.get("/api/search", params={"q": "wolf"}).json()
    assert found["contacts"][0]["hint"] is None


def test_names_that_start_with_the_query_come_first_then_by_name(empty_client):
    for name in ("Northgate", "Big North", "Alpha North", "North Star"):
        empty_client.post("/api/organizations", json={"name": name})
    found = empty_client.get("/api/search", params={"q": "north"}).json()
    assert _names(found["organizations"]) == ["North Star", "Northgate", "Alpha North", "Big North"]


def test_five_of_each_kind_at_most(empty_client):
    for n in range(7):
        empty_client.post("/api/organizations", json={"name": f"Acme {n}"})
    found = empty_client.get("/api/search", params={"q": "acme"}).json()
    assert _names(found["organizations"]) == [f"Acme {n}" for n in range(5)]


@pytest.mark.parametrize("query", ["", "   "])
def test_a_blank_query_finds_nothing(client, query):
    found = client.get("/api/search", params={"q": query}).json()
    assert found == {"organizations": [], "contacts": [], "deals": []}


def test_a_missing_query_finds_nothing(client):
    assert client.get("/api/search").json() == {"organizations": [], "contacts": [], "deals": []}


def test_needs_a_signed_in_person(anon_client):
    r = anon_client.get("/api/search", params={"q": "north"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"
