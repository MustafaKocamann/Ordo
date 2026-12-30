import pytest

from conftest import CASES, api_rules
from ordo import auth
from ordo.billing.bills import CATEGORIES

BILL = {
    "number": "ASM-1001",
    "supplier": "Allied Steel Mills",
    "category": "raw_materials",
    "amount_cents": 125050,
    "bill_date": "2026-11-18",
    "due_date": "2026-12-18",
}


@pytest.mark.parametrize("case", api_rules("bill"), ids=lambda c: f"{c['field']}={c['api']!r}")
def test_rules_from_cases(empty_client, check_rule, case):
    check_rule(empty_client, "/api/bills", case)


def test_the_categories_are_the_shared_ones():
    assert CATEGORIES == [c["key"] for c in CASES["bill_categories"]]


def test_a_new_bill_is_unpaid_and_shows_who_added_it(empty_client):
    r = empty_client.post("/api/bills", json={**BILL, "notes": "  "})
    assert r.status_code == 201
    bill = r.json()
    assert (bill["status"], bill["paid_on"], bill["notes"]) == ("unpaid", None, None)
    assert bill["created_by_name"] == "Ayşe Demir"
    assert "number_key" not in bill


def test_the_number_is_unique_per_supplier(empty_client):
    empty_client.post("/api/bills", json=BILL)
    r = empty_client.post(
        "/api/bills", json={**BILL, "number": " asm-1001 ", "supplier": "allied  steel mills"}
    )
    assert r.status_code == 409
    assert r.json()["error"]["fields"] == {
        "number": "This supplier already has a bill with this number"
    }
    other = empty_client.post("/api/bills", json={**BILL, "supplier": "Riverbank Logistics"})
    assert other.status_code == 201


def test_editing_keeps_its_own_number_and_its_payment(client, as_user):
    bill = client.post("/api/bills", json=BILL).json()
    client.post(f"/api/bills/{bill['id']}/pay")
    as_user(client, auth.SAM.id)
    r = client.put(f"/api/bills/{bill['id']}", json={**BILL, "amount_cents": 99})
    assert r.status_code == 200
    body = r.json()
    assert (body["amount_cents"], body["status"], body["updated_by"]) == (99, "paid", auth.SAM.id)
    taken = client.post("/api/bills", json={**BILL, "number": "ASM-2"}).json()
    clash = client.put(f"/api/bills/{taken['id']}", json=BILL)
    assert clash.status_code == 409


def test_paid_and_unpaid(empty_client):
    bill = empty_client.post("/api/bills", json=BILL).json()
    paid = empty_client.post(f"/api/bills/{bill['id']}/pay").json()
    assert (paid["status"], paid["paid_on"]) == ("paid", "2026-11-18")
    again = empty_client.post(f"/api/bills/{bill['id']}/pay")
    assert again.status_code == 409
    assert again.json()["error"]["message"] == "This bill is already paid."
    assert empty_client.post(f"/api/bills/{bill['id']}/unpay").json()["status"] == "unpaid"
    not_paid = empty_client.post(f"/api/bills/{bill['id']}/unpay")
    assert not_paid.json()["error"]["message"] == "This bill isn't paid yet."


def test_an_unpaid_bill_past_its_due_date_is_overdue(empty_client):
    bill = {**BILL, "bill_date": "2026-10-01", "due_date": "2026-11-17"}
    assert empty_client.post("/api/bills", json=bill).json()["status"] == "overdue"
    due_today = {**BILL, "number": "ASM-2", "due_date": "2026-11-18"}
    assert empty_client.post("/api/bills", json=due_today).json()["status"] == "unpaid"


def test_the_list_is_by_due_date(empty_client):
    empty_client.post("/api/bills", json={**BILL, "number": "late", "due_date": "2026-12-30"})
    empty_client.post("/api/bills", json={**BILL, "number": "soon", "due_date": "2026-11-20"})
    assert [b["number"] for b in empty_client.get("/api/bills").json()] == ["soon", "late"]


def test_delete(empty_client):
    bill = empty_client.post("/api/bills", json=BILL).json()
    assert empty_client.delete(f"/api/bills/{bill['id']}").status_code == 204
    assert empty_client.get(f"/api/bills/{bill['id']}").status_code == 404


@pytest.mark.parametrize(("method", "path"), [("get", ""), ("delete", ""), ("post", "/pay")])
def test_a_missing_bill_is_not_found(empty_client, method, path):
    r = getattr(empty_client, method)(f"/api/bills/999{path}")
    assert r.status_code == 404
    assert r.json()["error"]["message"] == "This bill doesn't exist. It may have been deleted."


def test_signed_out_every_route_refuses(anon_client):
    assert anon_client.get("/api/bills").status_code == 401
    assert anon_client.post("/api/bills", json=BILL).status_code == 401
    assert anon_client.post("/api/bills/1/pay").status_code == 401


def test_the_sample_bills(client):
    rows = client.get("/api/bills").json()
    counts = {s: sum(r["status"] == s for r in rows) for s in ("paid", "unpaid", "overdue")}
    assert counts == {"paid": 39, "unpaid": 4, "overdue": 7}
    assert {r["category"] for r in rows} <= set(CATEGORIES)
