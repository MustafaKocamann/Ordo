import pytest

from conftest import api_rules

LINE = {"description": "Steel shelving", "quantity": 2, "unit_price_cents": 18900}


def new_invoice(client, org_id: int, **changes) -> dict:
    body = {
        "organization_id": org_id,
        "issue_date": "2026-11-18",
        "due_date": "2026-12-18",
        "lines": [LINE],
        **changes,
    }
    r = client.post("/api/invoices", json=body)
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture
def org(empty_client) -> int:
    return empty_client.post("/api/organizations", json={"name": "Acme Supply"}).json()["id"]


@pytest.mark.parametrize("case", api_rules("invoice"), ids=lambda c: f"{c['field']}={c['api']!r}")
def test_rules_from_cases(empty_client, org, check_rule, case):
    check_rule(empty_client, "/api/invoices", case, {"$org": org})


def test_a_new_invoice_is_a_numbered_draft(empty_client, org):
    invoice = new_invoice(empty_client, org)
    assert (invoice["number"], invoice["status"], invoice["total_cents"]) == (1, "draft", 37800)
    assert (invoice["quote_id"], invoice["quote_number"], invoice["paid_on"]) == (None, None, None)
    assert new_invoice(empty_client, org)["number"] == 2


def test_sent_paid_and_unpaid(empty_client, org):
    invoice = new_invoice(empty_client, org)
    early = empty_client.post(f"/api/invoices/{invoice['id']}/pay")
    assert early.status_code == 409
    assert early.json()["error"]["message"] == "Only a sent invoice can be marked as paid."
    assert empty_client.post(f"/api/invoices/{invoice['id']}/send").json()["status"] == "sent"
    paid = empty_client.post(f"/api/invoices/{invoice['id']}/pay").json()
    assert (paid["status"], paid["paid_on"]) == ("paid", "2026-11-18")
    unpaid = empty_client.post(f"/api/invoices/{invoice['id']}/unpay").json()
    assert (unpaid["status"], unpaid["paid_on"]) == ("sent", None)
    again = empty_client.post(f"/api/invoices/{invoice['id']}/unpay")
    assert again.json()["error"]["message"] == "Only a paid invoice can be marked as unpaid."


def test_a_sent_invoice_past_its_due_date_is_overdue_and_can_be_paid(empty_client, org):
    invoice = new_invoice(empty_client, org, issue_date="2026-10-01", due_date="2026-11-17")
    assert empty_client.post(f"/api/invoices/{invoice['id']}/send").json()["status"] == "overdue"
    assert [i["status"] for i in empty_client.get("/api/invoices").json()] == ["overdue"]
    assert empty_client.post(f"/api/invoices/{invoice['id']}/pay").json()["status"] == "paid"


def test_only_a_draft_can_be_changed(empty_client, org):
    invoice = new_invoice(empty_client, org)
    body = {"organization_id": org, "issue_date": "2026-11-18", "due_date": "2026-12-01"}
    ok = empty_client.put(f"/api/invoices/{invoice['id']}", json={**body, "lines": [LINE]})
    assert ok.json()["due_date"] == "2026-12-01"
    empty_client.post(f"/api/invoices/{invoice['id']}/send")
    r = empty_client.put(f"/api/invoices/{invoice['id']}", json={**body, "lines": [LINE]})
    assert r.status_code == 409


def test_copy_to_a_new_draft(empty_client, org):
    invoice = new_invoice(empty_client, org, notes="Net 30")
    empty_client.post(f"/api/invoices/{invoice['id']}/send")
    copy = empty_client.post(f"/api/invoices/{invoice['id']}/copy").json()
    assert (copy["number"], copy["status"], copy["notes"]) == (2, "draft", "Net 30")
    assert (copy["issue_date"], copy["due_date"]) == ("2026-11-18", "2026-12-18")
    assert copy["lines"] == invoice["lines"]


def test_delete(empty_client, org):
    invoice = new_invoice(empty_client, org)
    assert empty_client.delete(f"/api/invoices/{invoice['id']}").status_code == 204
    assert empty_client.get("/api/invoices").json() == []


@pytest.mark.parametrize("path", ["", "/send", "/pay", "/unpay", "/copy"])
def test_a_missing_invoice_is_not_found(empty_client, path):
    method = "get" if path == "" else "post"
    r = getattr(empty_client, method)(f"/api/invoices/999{path}")
    assert r.status_code == 404
    assert r.json()["error"]["message"] == "This invoice doesn't exist. It may have been deleted."


def test_signed_out_every_route_refuses(anon_client):
    assert anon_client.get("/api/invoices").status_code == 401
    assert anon_client.post("/api/invoices/1/pay").status_code == 401


def test_the_sample_invoices(client):
    rows = client.get("/api/invoices").json()
    statuses = sorted(r["status"] for r in rows)
    assert statuses == ["draft", "overdue", "overdue", "paid", "paid", "paid", "paid", "sent"]
    from_quote = client.get("/api/invoices/1").json()
    assert from_quote["quote_number"] == 1
    assert from_quote["total_cents"] == client.get("/api/quotes/1").json()["total_cents"]


def _invoice_in(client, org: int, status: str) -> dict:
    """An invoice in one shown status. Overdue: sent, due yesterday (today is 18 Nov)."""
    dates = {"issue_date": "2026-10-01", "due_date": "2026-11-17"} if status == "overdue" else {}
    invoice = new_invoice(client, org, **dates)
    steps = {"draft": [], "sent": ["send"], "overdue": ["send"], "paid": ["send", "pay"]}[status]
    for step in steps:
        assert client.post(f"/api/invoices/{invoice['id']}/{step}").status_code == 200
    return client.get(f"/api/invoices/{invoice['id']}").json()


INVOICE_ACTIONS = {
    "send": ({"draft"}, "sent", "Only a draft can be marked as sent."),
    "pay": ({"sent", "overdue"}, "paid", "Only a sent invoice can be marked as paid."),
    "unpay": ({"paid"}, "sent", "Only a paid invoice can be marked as unpaid."),
}


@pytest.mark.parametrize("action", INVOICE_ACTIONS)
@pytest.mark.parametrize("status", ["draft", "sent", "overdue", "paid"])
def test_every_action_from_every_status(empty_client, org, status, action):
    allowed, to, message = INVOICE_ACTIONS[action]
    invoice = _invoice_in(empty_client, org, status)
    assert invoice["status"] == status
    r = empty_client.post(f"/api/invoices/{invoice['id']}/{action}")
    after = empty_client.get(f"/api/invoices/{invoice['id']}").json()["status"]
    if status in allowed:
        assert r.status_code == 200, r.text
        assert after == to
    else:
        assert r.status_code == 409
        assert r.json()["error"]["message"] == message
        assert after == status


def test_an_invoice_due_today_is_not_overdue_yet(empty_client, org):
    invoice = new_invoice(empty_client, org, issue_date="2026-11-01", due_date="2026-11-18")
    assert empty_client.post(f"/api/invoices/{invoice['id']}/send").json()["status"] == "sent"


def test_a_status_change_records_who_made_it(empty_client, org, as_user):
    from ordo import auth

    invoice = new_invoice(empty_client, org)
    as_user(empty_client, auth.SAM.id)
    assert empty_client.post(f"/api/invoices/{invoice['id']}/send").json()["updated_by"] == (
        auth.SAM.id
    )
