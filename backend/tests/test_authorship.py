"""Who added and who last changed each record, and how it reads back as created_by_name."""

import pytest
from sqlalchemy import select

from ordo import auth, db
from ordo.crm.tables import activities, contacts, deals, organizations

SAM = auth.SAM
AYSE = auth.AYSE


def stamps(table, row_id):
    """The created_by and updated_by stored for one row."""
    with db.engine().connect() as conn:
        row = conn.execute(
            select(table.c.created_by, table.c.updated_by).where(table.c.id == row_id)
        ).one()
    return row.created_by, row.updated_by


def deal_body(org_id, **kw):
    return {
        "name": "Order",
        "organization_id": org_id,
        "stage": "new",
        "value_cents": 100000,
        "probability": 10,
        "close_date": "2026-12-01",
        **kw,
    }


@pytest.fixture
def team(empty_client, as_user):
    """An empty database where Ayşe has added one organization, one contact and one deal."""
    c = empty_client
    org = c.post("/api/organizations", json={"name": "Alpha"}).json()
    contact = c.post("/api/contacts", json={"name": "Ann", "organization_id": org["id"]}).json()
    deal = c.post(
        "/api/deals", json=deal_body(org["id"], contact_id=contact["id"], name="Order")
    ).json()
    return {"client": c, "as_user": as_user, "org": org, "contact": contact, "deal": deal}


def test_adding_names_the_person_on_every_kind_of_record(team):
    c, org, contact, deal = team["client"], team["org"], team["contact"], team["deal"]
    note = c.post(
        "/api/activities",
        json={
            "kind": "note",
            "description": "Met",
            "happened_at": "2026-11-17T10:00",
            "deal_id": deal["id"],
        },
    ).json()
    assert org["created_by_name"] == contact["created_by_name"] == "Ayşe Demir"
    assert deal["created_by_name"] == note["created_by_name"] == "Ayşe Demir"
    for table, record in ((organizations, org), (contacts, contact), (deals, deal)):
        assert stamps(table, record["id"]) == (AYSE.id, AYSE.id)
    assert stamps(activities, note["id"]) == (AYSE.id, AYSE.id)


def test_a_later_edit_by_someone_else_keeps_the_creator(team):
    c, org = team["client"], team["org"]
    team["as_user"](c, SAM.id)
    r = c.put(f"/api/organizations/{org['id']}", json={"name": "Alpha Ltd"})
    assert r.status_code == 200
    assert r.json()["created_by_name"] == "Ayşe Demir"
    assert c.get(f"/api/organizations/{org['id']}").json()["created_by_name"] == "Ayşe Demir"
    assert stamps(organizations, org["id"]) == (AYSE.id, SAM.id)


def test_a_person_with_no_name_shows_as_their_email(empty_client, as_user):
    c = empty_client
    as_user(c, SAM.id)
    org = c.post("/api/organizations", json={"name": "Beta"}).json()
    contact = c.post("/api/contacts", json={"name": "Bea"}).json()
    deal = c.post("/api/deals", json=deal_body(org["id"])).json()
    note = c.post(
        "/api/activities",
        json={
            "kind": "call",
            "description": "Rang",
            "happened_at": "2026-11-17T10:00",
            "contact_id": contact["id"],
        },
    ).json()
    for record in (org, contact, deal, note):
        assert record["created_by_name"] == "sam@ordo.local"
    assert c.get(f"/api/deals/{deal['id']}").json()["created_by_name"] == "sam@ordo.local"
    assert [d["created_by_name"] for d in c.get("/api/deals").json()] == ["sam@ordo.local"]


def test_sample_data_has_no_author(client):
    sample = [
        client.get("/api/organizations/1").json(),
        client.get("/api/contacts/1").json(),
        client.get("/api/deals/1").json(),
        *client.get("/api/deals").json(),
        *client.get("/api/activities").json(),
        *client.get("/api/dashboard").json()["recent"],
    ]
    assert sample
    assert all(record["created_by_name"] is None for record in sample)
    assert all(record["created_by"] is None for record in sample)


def test_the_dashboard_recent_activity_carries_the_author(team):
    c, deal = team["client"], team["deal"]
    c.post(
        "/api/activities",
        json={
            "kind": "note",
            "description": "Met",
            "happened_at": "2026-11-17T10:00",
            "deal_id": deal["id"],
            "follow_up_date": "2026-11-18",
        },
    )
    d = c.get("/api/dashboard").json()
    assert [a["created_by_name"] for a in d["recent"]] == ["Ayşe Demir"] * len(d["recent"])
    assert d["follow_ups"]["today"][0]["created_by_name"] == "Ayşe Demir"


def test_moving_a_deal_records_the_stage_change_by_the_mover(team):
    c, deal = team["client"], team["deal"]
    team["as_user"](c, SAM.id)
    assert c.post(f"/api/deals/{deal['id']}/move", json={"stage": "qualified", "index": 0})
    entries = c.get(f"/api/activities?deal_id={deal['id']}").json()
    change = next(a for a in entries if a["kind"] == "stage_change")
    assert change["created_by_name"] == "sam@ordo.local"
    assert stamps(activities, change["id"]) == (SAM.id, SAM.id)
    assert stamps(deals, deal["id"]) == (AYSE.id, SAM.id)


def test_changing_the_stage_in_a_save_records_the_stage_change_by_the_editor(team):
    c, deal = team["client"], team["deal"]
    team["as_user"](c, SAM.id)
    r = c.put(f"/api/deals/{deal['id']}", json=deal_body(team["org"]["id"], stage="proposal"))
    assert r.status_code == 200
    change = next(a for a in c.get(f"/api/activities?deal_id={deal['id']}").json() if a["to_stage"])
    assert change["created_by_name"] == "sam@ordo.local"


def test_cards_a_move_passes_are_not_changed(team):
    c, org = team["client"], team["org"]
    other = c.post("/api/deals", json=deal_body(org["id"], name="Second")).json()
    team["as_user"](c, SAM.id)
    c.post(f"/api/deals/{other['id']}/move", json={"stage": "new", "index": 1})
    first_id = team["deal"]["id"]
    assert stamps(deals, first_id) == (AYSE.id, AYSE.id)
    assert stamps(deals, other["id"]) == (AYSE.id, SAM.id)
    assert c.get(f"/api/deals/{first_id}").json()["position"] == 0


def test_deleting_a_deal_leaves_the_cards_below_it_unchanged(team):
    c, org = team["client"], team["org"]
    first_id = team["deal"]["id"]
    # A new deal goes to the top of its column, so the first deal is below it, at position 1.
    above = c.post("/api/deals", json=deal_body(org["id"], name="Above")).json()
    assert c.get(f"/api/deals/{first_id}").json()["position"] == 1
    team["as_user"](c, SAM.id)
    assert c.delete(f"/api/deals/{above['id']}").status_code == 204
    assert c.get(f"/api/deals/{above['id']}").status_code == 404
    assert c.get(f"/api/deals/{first_id}").json()["position"] == 0
    assert stamps(deals, first_id) == (AYSE.id, AYSE.id)


def test_deleting_an_organization_stamps_the_contacts_and_deals_it_unlinks(team):
    c, org = team["client"], team["org"]
    team["as_user"](c, SAM.id)
    assert c.delete(f"/api/organizations/{org['id']}").status_code == 204
    assert stamps(contacts, team["contact"]["id"]) == (AYSE.id, SAM.id)
    assert stamps(deals, team["deal"]["id"]) == (AYSE.id, SAM.id)


def test_deleting_a_contact_stamps_the_deals_and_activities_it_unlinks(team):
    c, contact, deal = team["client"], team["contact"], team["deal"]
    note = c.post(
        "/api/activities",
        json={
            "kind": "note",
            "description": "Met",
            "happened_at": "2026-11-17T10:00",
            "contact_id": contact["id"],
        },
    ).json()
    team["as_user"](c, SAM.id)
    assert c.delete(f"/api/contacts/{contact['id']}").status_code == 204
    assert stamps(deals, deal["id"]) == (AYSE.id, SAM.id)
    assert stamps(activities, note["id"]) == (AYSE.id, SAM.id)


def test_deleting_a_deal_stamps_the_activities_it_unlinks(team):
    c, deal = team["client"], team["deal"]
    note = c.post(
        "/api/activities",
        json={
            "kind": "note",
            "description": "Met",
            "happened_at": "2026-11-17T10:00",
            "deal_id": deal["id"],
        },
    ).json()
    team["as_user"](c, SAM.id)
    assert c.delete(f"/api/deals/{deal['id']}").status_code == 204
    assert stamps(activities, note["id"]) == (AYSE.id, SAM.id)


def test_editing_an_activity_or_ticking_its_follow_up_stamps_the_editor(team):
    c, deal = team["client"], team["deal"]
    body = {
        "kind": "note",
        "description": "Met",
        "happened_at": "2026-11-17T10:00",
        "deal_id": deal["id"],
        "follow_up_date": "2026-11-20",
    }
    note = c.post("/api/activities", json=body).json()
    team["as_user"](c, SAM.id)
    assert c.put(f"/api/activities/{note['id']}", json={**body, "description": "Met again"})
    assert stamps(activities, note["id"]) == (AYSE.id, SAM.id)
    team["as_user"](c, AYSE.id)
    assert c.patch(f"/api/activities/{note['id']}/follow-up", json={"done": True})
    assert stamps(activities, note["id"]) == (AYSE.id, AYSE.id)
    team["as_user"](c, SAM.id)
    assert c.patch(f"/api/activities/{note['id']}/follow-up", json={"done": False})
    assert stamps(activities, note["id"]) == (AYSE.id, SAM.id)


def test_editing_a_contact_or_a_deal_stamps_the_editor(team):
    c, org, contact, deal = team["client"], team["org"], team["contact"], team["deal"]
    team["as_user"](c, SAM.id)
    assert c.put(
        f"/api/contacts/{contact['id']}", json={"name": "Ann B", "organization_id": org["id"]}
    )
    assert c.put(f"/api/deals/{deal['id']}", json=deal_body(org["id"], name="Bigger"))
    assert stamps(contacts, contact["id"]) == (AYSE.id, SAM.id)
    assert stamps(deals, deal["id"]) == (AYSE.id, SAM.id)


@pytest.mark.parametrize("who", ["local-ayse", "someone-else", None])
def test_created_by_in_a_request_body_is_ignored(empty_client, as_user, who):
    c = empty_client
    as_user(c, SAM.id)
    forged = {"created_by": who, "updated_by": who}
    org = c.post("/api/organizations", json={"name": "Alpha", **forged}).json()
    contact = c.post("/api/contacts", json={"name": "Ann", **forged}).json()
    deal = c.post("/api/deals", json={**deal_body(org["id"]), **forged}).json()
    note = c.post(
        "/api/activities",
        json={
            "kind": "note",
            "description": "Met",
            "happened_at": "2026-11-17T10:00",
            "deal_id": deal["id"],
            **forged,
        },
    ).json()
    assert c.put(f"/api/organizations/{org['id']}", json={"name": "Alpha 2", **forged})
    for table, record in ((organizations, org), (contacts, contact), (deals, deal)):
        assert stamps(table, record["id"])[0] == SAM.id
    assert stamps(organizations, org["id"]) == (SAM.id, SAM.id)
    assert stamps(activities, note["id"]) == (SAM.id, SAM.id)


def test_a_deal_of_a_hundred_billion_dollars_adds_up(empty_client):
    """value_cents is 64-bit, and the sum that reads it back must stay an integer."""
    c = empty_client
    org = c.post("/api/organizations", json={"name": "Alpha"}).json()
    big = 10_000_000_000_000
    c.post("/api/deals", json=deal_body(org["id"], value_cents=big))
    c.post("/api/deals", json=deal_body(org["id"], value_cents=big, name="Twin"))
    listed = c.get("/api/organizations").json()
    assert listed[0]["open_value_cents"] == 2 * big
    assert isinstance(listed[0]["open_value_cents"], int)
    assert c.get("/api/dashboard").json()["open"]["value_cents"] == 2 * big
