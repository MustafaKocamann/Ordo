import pytest
from sqlalchemy import select

from conftest import api_rules
from ordo import db
from ordo.crm.tables import activities, deals


@pytest.mark.parametrize("case", api_rules("contact"), ids=lambda c: f"{c['field']}={c['api']!r}")
def test_rules_from_cases(empty_client, check_rule, case):
    check_rule(empty_client, "/api/contacts", case)


def test_status_is_lead_by_default_and_organization_optional(empty_client):
    r = empty_client.post("/api/contacts", json={"name": "Dana Reyes"})
    assert r.status_code == 201
    assert r.json()["status"] == "lead" and r.json()["organization_id"] is None


def test_organization_must_exist(empty_client):
    r = empty_client.post("/api/contacts", json={"name": "Dana", "organization_id": 999})
    assert r.status_code == 422 and "organization_id" in r.json()["error"]["fields"]


def test_email_unique_ignoring_capitals(empty_client):
    empty_client.post("/api/contacts", json={"name": "A", "email": "dana@harbor.example"})
    r = empty_client.post("/api/contacts", json={"name": "B", "email": "DANA@Harbor.example"})
    assert r.status_code == 409
    assert r.json()["error"]["fields"] == {"email": "Another contact already uses this email"}
    # several contacts may have no email
    assert empty_client.post("/api/contacts", json={"name": "C"}).status_code == 201
    assert empty_client.post("/api/contacts", json={"name": "D", "email": ""}).status_code == 201


def test_update_keeps_its_own_email(empty_client):
    c = empty_client.post("/api/contacts", json={"name": "A", "email": "a@x.example"}).json()
    r = empty_client.put(
        f"/api/contacts/{c['id']}",
        json={"name": "A2", "email": "A@x.example", "status": "customer"},
    )
    assert r.status_code == 200 and r.json()["status"] == "customer"


def test_list_includes_organization_name(client):
    rows = client.get("/api/contacts").json()
    assert len(rows) == 60
    assert all(c["organization_name"] for c in rows if c["organization_id"])
    assert 2 <= len([c for c in rows if not c["organization_id"]]) <= 3


def test_read_includes_deals_as_main_contact(client):
    with db.engine().connect() as c:
        contact_id = (
            c.execute(select(deals.c.contact_id).where(deals.c.contact_id.is_not(None)))
            .scalars()
            .first()
        )
    r = client.get(f"/api/contacts/{contact_id}").json()
    assert r["deals"] and r["organization_name"]


def test_delete_keeps_deals_and_activities_and_impact_matches(client):
    with db.engine().connect() as c:
        contact_id = (
            c.execute(
                select(activities.c.contact_id).where(
                    activities.c.contact_id.is_not(None), activities.c.deal_id.is_not(None)
                )
            )
            .scalars()
            .first()
        )
        deal_ids = (
            c.execute(select(deals.c.id).where(deals.c.contact_id == contact_id)).scalars().all()
        )
        acts = c.execute(
            select(activities.c.id, activities.c.deal_id).where(
                activities.c.contact_id == contact_id
            )
        ).all()
    impact = client.get(f"/api/contacts/{contact_id}/delete-impact").json()
    assert impact["deals"] == len(deal_ids)
    assert impact["activities"] == len(acts)
    assert impact["activities_on_deals"] == len([a for a in acts if a.deal_id])
    assert impact["activities_dashboard_only"] == len([a for a in acts if not a.deal_id])

    assert client.delete(f"/api/contacts/{contact_id}").status_code == 204
    assert client.get(f"/api/contacts/{contact_id}").status_code == 404
    with db.engine().connect() as c:
        for d in deal_ids:
            assert c.execute(select(deals.c.contact_id).where(deals.c.id == d)).scalar_one() is None
        for a in acts:
            row = c.execute(select(activities).where(activities.c.id == a.id)).one()
            assert row.contact_id is None and row.contact_deleted == 1 and row.deal_id == a.deal_id


def test_delete_keeps_their_quotes_and_invoices_and_says_so(empty_client, as_user):
    from ordo import auth

    org = empty_client.post("/api/organizations", json={"name": "Acme"}).json()["id"]
    dana = empty_client.post("/api/contacts", json={"name": "Dana", "organization_id": org}).json()
    line = {"description": "Bolts", "quantity": 1, "unit_price_cents": 100}
    base = {"organization_id": org, "contact_id": dana["id"], "issue_date": "2026-11-18"}
    quote = empty_client.post(
        "/api/quotes", json={**base, "expiry_date": "2026-12-18", "lines": [line]}
    ).json()
    invoice = empty_client.post(
        "/api/invoices", json={**base, "due_date": "2026-12-18", "lines": [line]}
    ).json()
    assert empty_client.get(f"/api/contacts/{dana['id']}/delete-impact").json()["documents"] == 2
    as_user(empty_client, auth.SAM.id)
    assert empty_client.delete(f"/api/contacts/{dana['id']}").status_code == 204
    for path in (f"/api/quotes/{quote['id']}", f"/api/invoices/{invoice['id']}"):
        kept = empty_client.get(path).json()
        assert (kept["contact_id"], kept["updated_by"]) == (None, auth.SAM.id)
