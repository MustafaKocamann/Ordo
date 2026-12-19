import pytest

from conftest import api_rules
from ordo import auth

LINE = {"description": "Steel shelving", "quantity": 2, "unit_price_cents": 18900}


def new_quote(client, org_id: int, **changes) -> dict:
    body = {
        "organization_id": org_id,
        "issue_date": "2026-11-18",
        "expiry_date": "2026-12-18",
        "lines": [LINE],
        **changes,
    }
    r = client.post("/api/quotes", json=body)
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture
def org(empty_client) -> int:
    return empty_client.post("/api/organizations", json={"name": "Acme Supply"}).json()["id"]


@pytest.mark.parametrize("case", api_rules("quote"), ids=lambda c: f"{c['field']}={c['api']!r}")
def test_rules_from_cases(empty_client, org, check_rule, case):
    check_rule(empty_client, "/api/quotes", case, {"$org": org})


def test_a_new_quote_is_a_numbered_draft_with_its_total(empty_client, org):
    quote = new_quote(
        empty_client,
        org,
        lines=[LINE, {"description": "  Bolts ", "quantity": 100, "unit_price_cents": 12}],
        notes="  ",
    )
    assert quote["number"] == 1
    assert quote["status"] == "draft"
    assert quote["organization_name"] == "Acme Supply"
    assert quote["total_cents"] == 2 * 18900 + 1200
    assert quote["notes"] is None
    assert quote["created_by_name"] == "Ayşe Demir"
    assert quote["invoice_id"] is None
    assert [(line["description"], line["amount_cents"]) for line in quote["lines"]] == [
        ("Steel shelving", 37800),
        ("Bolts", 1200),
    ]
    assert new_quote(empty_client, org)["number"] == 2


def test_the_contact_must_be_at_the_organization(empty_client, org):
    other = empty_client.post("/api/organizations", json={"name": "Other"}).json()["id"]
    there = empty_client.post(
        "/api/contacts", json={"name": "Dana", "organization_id": other}
    ).json()["id"]
    r = empty_client.post(
        "/api/quotes",
        json={
            "organization_id": org,
            "contact_id": there,
            "issue_date": "2026-11-18",
            "expiry_date": "2026-12-18",
            "lines": [LINE],
        },
    )
    assert r.status_code == 422
    assert r.json()["error"]["fields"] == {"contact_id": "This contact isn't at this organization"}
    here = empty_client.post("/api/contacts", json={"name": "Ann", "organization_id": org}).json()
    assert new_quote(empty_client, org, contact_id=here["id"])["contact_name"] == "Ann"


@pytest.mark.parametrize(
    ("changes", "field", "message"),
    [
        (
            {"organization_id": 999},
            "organization_id",
            "This organization doesn't exist. It may have been deleted.",
        ),
        (
            {"contact_id": 999},
            "contact_id",
            "This contact doesn't exist. It may have been deleted.",
        ),
        (
            {"lines": [{**LINE, "product_id": 999}]},
            "lines",
            "This product doesn't exist. It may have been deleted.",
        ),
    ],
)
def test_missing_links_are_refused(empty_client, org, changes, field, message):
    body = {
        "organization_id": org,
        "issue_date": "2026-11-18",
        "expiry_date": "2026-12-18",
        "lines": [LINE],
        **changes,
    }
    r = empty_client.post("/api/quotes", json=body)
    assert r.status_code == 422
    assert r.json()["error"]["fields"] == {field: message}


def test_a_line_keeps_its_product_and_its_own_price(empty_client, org):
    product = empty_client.post(
        "/api/products", json={"name": "Racking", "unit_price_cents": 5000}
    ).json()
    quote = new_quote(empty_client, org, lines=[{**LINE, "product_id": product["id"]}])
    assert quote["lines"][0]["product_id"] == product["id"]
    empty_client.delete(f"/api/products/{product['id']}")
    line = empty_client.get(f"/api/quotes/{quote['id']}").json()["lines"][0]
    assert (line["product_id"], line["unit_price_cents"]) == (None, 18900)


def test_a_draft_can_be_changed_and_its_lines_replaced(client, org, as_user):
    quote = new_quote(client, org)
    as_user(client, auth.SAM.id)
    r = client.put(
        f"/api/quotes/{quote['id']}",
        json={
            "organization_id": org,
            "issue_date": "2026-11-20",
            "expiry_date": "2026-11-30",
            "lines": [{"description": "Bolts", "quantity": 3, "unit_price_cents": 100}],
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert (body["issue_date"], body["total_cents"], len(body["lines"])) == ("2026-11-20", 300, 1)
    assert body["updated_by"] == auth.SAM.id
    assert body["number"] == quote["number"]


def test_only_a_draft_can_be_changed(empty_client, org):
    quote = new_quote(empty_client, org)
    empty_client.post(f"/api/quotes/{quote['id']}/send")
    body = {
        "organization_id": org,
        "issue_date": "2026-11-18",
        "expiry_date": "2026-12-18",
        "lines": [LINE],
    }
    r = empty_client.put(f"/api/quotes/{quote['id']}", json=body)
    assert r.status_code == 409
    assert r.json()["error"]["message"] == (
        "Only a draft can be changed. Copy it to a new draft to make changes."
    )


def test_sent_then_accepted(empty_client, org):
    quote = new_quote(empty_client, org)
    assert empty_client.post(f"/api/quotes/{quote['id']}/send").json()["status"] == "sent"
    again = empty_client.post(f"/api/quotes/{quote['id']}/send")
    assert again.status_code == 409
    assert again.json()["error"]["message"] == "Only a draft can be marked as sent."
    assert empty_client.post(f"/api/quotes/{quote['id']}/accept").json()["status"] == "accepted"
    declined = empty_client.post(f"/api/quotes/{quote['id']}/decline")
    assert declined.json()["error"]["message"] == "Only a draft or sent quote can be declined."


def test_a_draft_can_be_declined_but_not_accepted(empty_client, org):
    quote = new_quote(empty_client, org)
    r = empty_client.post(f"/api/quotes/{quote['id']}/accept")
    assert r.status_code == 409
    assert r.json()["error"]["message"] == "Only a sent quote can be marked as accepted."
    assert empty_client.post(f"/api/quotes/{quote['id']}/decline").json()["status"] == "declined"


def test_a_sent_quote_past_its_date_is_expired_and_can_still_be_answered(empty_client, org):
    quote = new_quote(empty_client, org, issue_date="2026-10-01", expiry_date="2026-11-17")
    sent = empty_client.post(f"/api/quotes/{quote['id']}/send").json()
    assert sent["status"] == "expired"
    assert [q["status"] for q in empty_client.get("/api/quotes").json()] == ["expired"]
    assert empty_client.post(f"/api/quotes/{quote['id']}/accept").json()["status"] == "accepted"


def test_a_draft_past_its_date_is_still_a_draft(empty_client, org):
    quote = new_quote(empty_client, org, issue_date="2026-10-01", expiry_date="2026-11-17")
    assert quote["status"] == "draft"


def test_copy_to_a_new_draft(empty_client, org):
    quote = new_quote(empty_client, org, notes="Delivery included", issue_date="2026-10-01")
    empty_client.post(f"/api/quotes/{quote['id']}/decline")
    r = empty_client.post(f"/api/quotes/{quote['id']}/copy")
    assert r.status_code == 201
    copy = r.json()
    assert copy["number"] == 2
    assert copy["status"] == "draft"
    assert (copy["issue_date"], copy["expiry_date"]) == ("2026-11-18", "2026-12-18")
    assert copy["notes"] == "Delivery included"
    assert copy["lines"] == quote["lines"]
    assert empty_client.get(f"/api/quotes/{quote['id']}").json()["status"] == "declined"


def test_an_accepted_quote_becomes_a_draft_invoice(empty_client, org):
    contact = empty_client.post(
        "/api/contacts", json={"name": "Dana", "organization_id": org}
    ).json()
    product = empty_client.post(
        "/api/products", json={"name": "Racking", "unit_price_cents": 5000}
    ).json()
    quote = new_quote(
        empty_client,
        org,
        contact_id=contact["id"],
        notes="Delivery included",
        lines=[
            {
                "product_id": product["id"],
                "description": "Racking at agreed price",
                "quantity": 2,
                "unit_price_cents": 18900,
            },
            {"description": "Delivery", "quantity": 3, "unit_price_cents": 5050},
        ],
    )
    changed_product = empty_client.put(
        f"/api/products/{product['id']}",
        json={"name": "Racking", "unit_price_cents": 25000},
    ).json()
    assert changed_product["unit_price_cents"] == 25000
    refused = empty_client.post(f"/api/quotes/{quote['id']}/invoice")
    assert refused.status_code == 409
    assert refused.json()["error"]["message"] == "Only an accepted quote can be invoiced."
    empty_client.post(f"/api/quotes/{quote['id']}/send")
    empty_client.post(f"/api/quotes/{quote['id']}/accept")
    r = empty_client.post(f"/api/quotes/{quote['id']}/invoice")
    assert r.status_code == 201
    invoice = r.json()
    assert (invoice["status"], invoice["quote_id"], invoice["quote_number"]) == ("draft", 1, 1)
    assert (invoice["organization_id"], invoice["contact_id"], invoice["notes"]) == (
        quote["organization_id"],
        quote["contact_id"],
        quote["notes"],
    )
    assert invoice["due_date"] == "2026-12-18"
    assert invoice["total_cents"] == quote["total_cents"]
    assert invoice["lines"] == quote["lines"]
    invoiced = empty_client.get(f"/api/quotes/{quote['id']}").json()
    assert (invoiced["invoice_id"], invoiced["invoice_number"]) == (invoice["id"], 1)
    again = empty_client.post(f"/api/quotes/{quote['id']}/invoice")
    assert again.status_code == 409
    assert again.json()["error"]["message"] == "This quote has already been invoiced."


def test_deleting_a_quote_keeps_its_invoice(empty_client, org, as_user):
    quote = new_quote(empty_client, org)
    empty_client.post(f"/api/quotes/{quote['id']}/send")
    empty_client.post(f"/api/quotes/{quote['id']}/accept")
    invoice = empty_client.post(f"/api/quotes/{quote['id']}/invoice").json()
    as_user(empty_client, auth.SAM.id)
    assert empty_client.delete(f"/api/quotes/{quote['id']}").status_code == 204
    assert empty_client.get(f"/api/quotes/{quote['id']}").status_code == 404
    kept = empty_client.get(f"/api/invoices/{invoice['id']}").json()
    assert (kept["quote_id"], kept["quote_number"], len(kept["lines"])) == (None, None, 1)
    assert kept["updated_by"] == auth.SAM.id


def _body(org: int, contact: int | None) -> dict:
    return {
        "organization_id": org,
        "contact_id": contact,
        "issue_date": "2026-11-18",
        "expiry_date": "2026-12-18",
        "lines": [LINE],
    }


def test_a_contact_who_moved_does_not_block_saving_the_draft(empty_client, org):
    """As a deal's main contact: the rule applies only when the links change."""
    other = empty_client.post("/api/organizations", json={"name": "Other"}).json()["id"]
    dana = empty_client.post("/api/contacts", json={"name": "Dana", "organization_id": org}).json()
    ann = empty_client.post("/api/contacts", json={"name": "Ann", "organization_id": other}).json()
    quote = new_quote(empty_client, org, contact_id=dana["id"])
    moved = empty_client.put(
        f"/api/contacts/{dana['id']}", json={"name": "Dana", "organization_id": other}
    )
    assert moved.status_code == 200
    kept = empty_client.put(f"/api/quotes/{quote['id']}", json=_body(org, dana["id"]))
    assert kept.status_code == 200, kept.text
    changed = empty_client.put(f"/api/quotes/{quote['id']}", json=_body(org, ann["id"]))
    assert changed.status_code == 422
    assert changed.json()["error"]["fields"] == {
        "contact_id": "This contact isn't at this organization"
    }


def _quote_in(client, org: int, status: str) -> dict:
    """A quote in one shown status. Expired: sent, valid until yesterday (today is 18 Nov)."""
    dates = {"issue_date": "2026-10-01", "expiry_date": "2026-11-17"} if status == "expired" else {}
    quote = new_quote(client, org, **dates)
    steps = {
        "draft": [],
        "sent": ["send"],
        "expired": ["send"],
        "accepted": ["send", "accept"],
        "declined": ["decline"],
    }[status]
    for step in steps:
        assert client.post(f"/api/quotes/{quote['id']}/{step}").status_code == 200
    return client.get(f"/api/quotes/{quote['id']}").json()


QUOTE_ACTIONS = {
    "send": ({"draft"}, "sent", "Only a draft can be marked as sent."),
    "accept": ({"sent", "expired"}, "accepted", "Only a sent quote can be marked as accepted."),
    "decline": (
        {"draft", "sent", "expired"},
        "declined",
        "Only a draft or sent quote can be declined.",
    ),
    "invoice": ({"accepted"}, None, "Only an accepted quote can be invoiced."),
}


@pytest.mark.parametrize("action", QUOTE_ACTIONS)
@pytest.mark.parametrize("status", ["draft", "sent", "expired", "accepted", "declined"])
def test_every_action_from_every_status(empty_client, org, status, action):
    allowed, to, message = QUOTE_ACTIONS[action]
    quote = _quote_in(empty_client, org, status)
    assert quote["status"] == status
    r = empty_client.post(f"/api/quotes/{quote['id']}/{action}")
    after = empty_client.get(f"/api/quotes/{quote['id']}").json()["status"]
    if status in allowed:
        assert r.status_code == (201 if action == "invoice" else 200), r.text
        assert after == (to or status)
    else:
        assert r.status_code == 409
        assert r.json()["error"]["message"] == message
        assert after == status


def test_a_quote_valid_until_today_is_not_expired_yet(empty_client, org):
    quote = new_quote(empty_client, org, issue_date="2026-11-01", expiry_date="2026-11-18")
    assert empty_client.post(f"/api/quotes/{quote['id']}/send").json()["status"] == "sent"


def test_deleting_the_organization_keeps_its_quotes(empty_client, org):
    quote = new_quote(empty_client, org)
    impact = empty_client.get(f"/api/organizations/{org}/delete-impact").json()
    assert impact["documents"] == 1
    empty_client.delete(f"/api/organizations/{org}")
    kept = empty_client.get(f"/api/quotes/{quote['id']}").json()
    assert (kept["organization_id"], kept["organization_name"]) == (None, None)


def test_the_list_is_newest_first(empty_client, org):
    new_quote(empty_client, org)
    new_quote(empty_client, org)
    rows = empty_client.get("/api/quotes").json()
    assert [r["number"] for r in rows] == [2, 1]
    assert "lines" not in rows[0]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", ""),
        ("put", ""),
        ("delete", ""),
        ("post", "/send"),
        ("post", "/accept"),
        ("post", "/decline"),
        ("post", "/copy"),
        ("post", "/invoice"),
    ],
)
def test_a_missing_quote_is_not_found(empty_client, method, path):
    body = {"organization_id": 1, "issue_date": "2026-11-18", "expiry_date": "2026-12-18"}
    kwargs = {"json": {**body, "lines": [LINE]}} if method == "put" else {}
    r = getattr(empty_client, method)(f"/api/quotes/999{path}", **kwargs)
    assert r.status_code == 404
    assert r.json()["error"]["message"] == "This quote doesn't exist. It may have been deleted."


def test_signed_out_every_route_refuses(anon_client):
    assert anon_client.get("/api/quotes").status_code == 401
    assert anon_client.post("/api/quotes", json={}).status_code == 401
    assert anon_client.get("/api/quotes/1").status_code == 401
    assert anon_client.post("/api/quotes/1/send").status_code == 401
    assert anon_client.delete("/api/quotes/1").status_code == 401


def test_the_sample_quotes(client):
    rows = client.get("/api/quotes").json()
    statuses = sorted(r["status"] for r in rows)
    assert statuses == [
        "accepted",
        "accepted",
        "accepted",
        "declined",
        "declined",
        "draft",
        "draft",
        "expired",
        "sent",
        "sent",
    ]
    first = client.get("/api/quotes/1").json()
    assert first["created_by_name"] is None
    assert first["invoice_id"] == 1
    assert first["total_cents"] == 12 * 18900 + 8 * 14250
