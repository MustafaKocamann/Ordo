import pytest

from conftest import api_rules


@pytest.mark.parametrize(
    "case", api_rules("organization"), ids=lambda c: f"{c['field']}={c['api']!r}"
)
def test_rules_from_cases(empty_client, check_rule, case):
    check_rule(empty_client, "/api/organizations", case)


def test_website_gets_https_added(empty_client):
    r = empty_client.post("/api/organizations", json={"name": "Acme", "website": "acme.example"})
    assert r.json()["website"] == "https://acme.example"


def test_text_is_trimmed_and_blank_becomes_null(empty_client):
    r = empty_client.post(
        "/api/organizations", json={"name": "  Acme  ", "industry": "   ", "notes": ""}
    )
    assert r.json()["name"] == "Acme"
    assert r.json()["industry"] is None and r.json()["notes"] is None


def test_name_unique_ignoring_capitals_and_spaces(empty_client):
    assert (
        empty_client.post("/api/organizations", json={"name": "Northgate Supply"}).status_code
        == 201
    )
    r = empty_client.post("/api/organizations", json={"name": "  northgate   SUPPLY "})
    assert r.status_code == 409
    assert r.json()["error"]["fields"] == {"name": "An organization with this name already exists"}


def test_update_keeps_its_own_name_but_not_another_ones(empty_client):
    a = empty_client.post("/api/organizations", json={"name": "Alpha"}).json()
    empty_client.post("/api/organizations", json={"name": "Beta"})
    assert (
        empty_client.put(
            f"/api/organizations/{a['id']}", json={"name": "ALPHA", "industry": "HVAC"}
        ).status_code
        == 200
    )
    assert (
        empty_client.put(f"/api/organizations/{a['id']}", json={"name": "beta"}).status_code == 409
    )
    r = empty_client.get(f"/api/organizations/{a['id']}")
    assert r.json()["name"] == "ALPHA" and r.json()["industry"] == "HVAC"


def test_missing_organization_is_404(empty_client):
    for r in (
        empty_client.get("/api/organizations/999"),
        empty_client.put("/api/organizations/999", json={"name": "X"}),
        empty_client.delete("/api/organizations/999"),
        empty_client.get("/api/organizations/999/delete-impact"),
    ):
        assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


def test_list_counts_and_open_value(client):
    rows = {o["name"]: o for o in client.get("/api/organizations").json()}
    assert len(rows) == 20
    row = rows["Northgate Supply"]
    org = client.get(f"/api/organizations/{row['id']}").json()
    assert row["contact_count"] == len(org["contacts"])
    open_deals = [
        d for d in org["deals"] if d["stage"] in ("new", "qualified", "proposal", "negotiation")
    ]
    assert row["open_deal_count"] == len(open_deals)
    assert row["open_value_cents"] == sum(d["value_cents"] for d in open_deals)
    assert rows["Oakmont Hardware Co."]["open_deal_count"] == 0


def test_read_includes_contacts_and_deals(client):
    org = client.get("/api/organizations/1").json()
    assert org["name"] == "Northgate Supply"
    assert len(org["contacts"]) == 3
    assert {"id", "name", "job_title", "status"} <= set(org["contacts"][0])
    assert all(
        {"id", "name", "stage", "value_cents", "close_date", "is_late"} <= set(d)
        for d in org["deals"]
    )


def test_delete_keeps_contacts_and_deals_unlinked_and_impact_matches(client):
    org = client.get("/api/organizations/1").json()
    impact = client.get("/api/organizations/1/delete-impact").json()
    documents = sum(
        r["organization_id"] == 1
        for path in ("/api/quotes", "/api/invoices")
        for r in client.get(path).json()
    )
    assert documents == 2
    assert impact == {
        "contacts": len(org["contacts"]),
        "deals": len(org["deals"]),
        "documents": documents,
    }
    assert client.delete("/api/organizations/1").status_code == 204
    assert client.get("/api/organizations/1").status_code == 404
    for c in org["contacts"]:
        kept = client.get(f"/api/contacts/{c['id']}").json()
        assert kept["organization_id"] is None and kept["organization_name"] is None
    deals = {d["id"]: d for d in client.get("/api/deals").json()}
    assert org["deals"]
    for d in org["deals"]:
        assert deals[d["id"]]["organization_id"] is None


def test_industries_list_distinct_values(client):
    industries = client.get("/api/organizations/industries").json()
    assert "Packaging" in industries and len(industries) == len(set(industries))
