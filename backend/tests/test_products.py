import pytest

from conftest import api_rules
from ordo import auth

SHELVING = {"name": "Steel shelving", "description": "Five shelves", "unit_price_cents": 18900}


@pytest.mark.parametrize("case", api_rules("product"), ids=lambda c: f"{c['field']}={c['api']!r}")
def test_rules_from_cases(empty_client, check_rule, case):
    check_rule(empty_client, "/api/products", case)


def test_a_new_product_is_active_and_shows_who_added_it(empty_client):
    r = empty_client.post("/api/products", json=SHELVING)
    assert r.status_code == 201
    body = r.json()
    assert body["archived"] is False
    assert body["unit_price_cents"] == 18900
    assert body["created_by_name"] == "Ayşe Demir"
    assert "name_key" not in body


def test_text_is_trimmed_and_blank_becomes_null(empty_client):
    r = empty_client.post(
        "/api/products",
        json={"name": "  Pallet wrap  ", "description": "  ", "unit_price_cents": 1},
    )
    assert r.json()["name"] == "Pallet wrap"
    assert r.json()["description"] is None


def test_name_unique_ignoring_capitals_and_spaces(empty_client):
    assert empty_client.post("/api/products", json=SHELVING).status_code == 201
    r = empty_client.post("/api/products", json={**SHELVING, "name": "  steel   SHELVING "})
    assert r.status_code == 409
    assert r.json()["error"]["fields"] == {"name": "A product with this name already exists"}


def test_a_product_keeps_its_own_name_when_saved_again(empty_client):
    new_id = empty_client.post("/api/products", json=SHELVING).json()["id"]
    r = empty_client.put(f"/api/products/{new_id}", json={**SHELVING, "unit_price_cents": 19900})
    assert r.status_code == 200
    assert r.json()["unit_price_cents"] == 19900


def test_renaming_to_another_products_name_is_refused(empty_client):
    empty_client.post("/api/products", json=SHELVING)
    other = empty_client.post("/api/products", json={**SHELVING, "name": "Racking"}).json()["id"]
    r = empty_client.put(f"/api/products/{other}", json=SHELVING)
    assert r.status_code == 409


def test_list_holds_archived_products_too_sorted_by_name(empty_client):
    empty_client.post("/api/products", json={**SHELVING, "name": "Zinc bolts"})
    empty_client.post("/api/products", json={**SHELVING, "name": "Anchor", "archived": True})
    rows = empty_client.get("/api/products").json()
    assert [(r["name"], r["archived"]) for r in rows] == [("Anchor", True), ("Zinc bolts", False)]
    assert set(rows[0]) == {"id", "name", "description", "unit_price_cents", "archived"}


def test_archiving_and_making_active_again(client, as_user):
    new_id = client.post("/api/products", json=SHELVING).json()["id"]
    as_user(client, auth.SAM.id)
    archived = client.put(f"/api/products/{new_id}", json={**SHELVING, "archived": True}).json()
    assert archived["archived"] is True
    assert archived["updated_by"] == auth.SAM.id
    assert archived["created_by_name"] == "Ayşe Demir"
    active = client.put(f"/api/products/{new_id}", json={**SHELVING, "archived": False}).json()
    assert active["archived"] is False
    assert client.get(f"/api/products/{new_id}").json()["archived"] is False


def test_delete(empty_client):
    new_id = empty_client.post("/api/products", json=SHELVING).json()["id"]
    assert empty_client.delete(f"/api/products/{new_id}").status_code == 204
    assert empty_client.get(f"/api/products/{new_id}").status_code == 404
    assert empty_client.get("/api/products").json() == []


def test_delete_keeps_the_quote_lines_made_from_it(empty_client, as_user):
    from ordo import auth

    product = empty_client.post("/api/products", json=SHELVING).json()
    org = empty_client.post("/api/organizations", json={"name": "Acme"}).json()["id"]
    line = {"product_id": product["id"], "description": "Shelving", "quantity": 2}
    quote = empty_client.post(
        "/api/quotes",
        json={
            "organization_id": org,
            "issue_date": "2026-11-18",
            "expiry_date": "2026-12-18",
            "lines": [{**line, "unit_price_cents": 18900}],
        },
    ).json()
    as_user(empty_client, auth.SAM.id)
    assert empty_client.delete(f"/api/products/{product['id']}").status_code == 204
    kept = empty_client.get(f"/api/quotes/{quote['id']}").json()
    assert kept["lines"][0]["product_id"] is None
    assert (kept["lines"][0]["description"], kept["total_cents"]) == ("Shelving", 37800)
    assert kept["updated_by"] == auth.SAM.id


@pytest.mark.parametrize("method", ["get", "put", "delete"])
def test_a_missing_product_is_not_found(empty_client, method):
    kwargs = {"json": SHELVING} if method == "put" else {}
    r = getattr(empty_client, method)("/api/products/999", **kwargs)
    assert r.status_code == 404
    assert r.json()["error"]["message"] == "This product doesn't exist. It may have been deleted."


def test_signed_out_every_route_refuses(anon_client):
    assert anon_client.get("/api/products").status_code == 401
    assert anon_client.post("/api/products", json=SHELVING).status_code == 401
    assert anon_client.get("/api/products/1").status_code == 401
    assert anon_client.put("/api/products/1", json=SHELVING).status_code == 401
    assert anon_client.delete("/api/products/1").status_code == 401


def test_the_sample_catalogue(client):
    rows = client.get("/api/products").json()
    assert len(rows) == 16
    assert sum(r["archived"] for r in rows) == 3
    assert client.get(f"/api/products/{rows[0]['id']}").json()["created_by_name"] is None
