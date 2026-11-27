import pytest

from conftest import TODAY, api_rules


@pytest.fixture
def world(empty_client):
    c = empty_client
    a = c.post("/api/organizations", json={"name": "Alpha"}).json()["id"]
    b = c.post("/api/organizations", json={"name": "Beta"}).json()["id"]
    ann = c.post("/api/contacts", json={"name": "Ann", "organization_id": a}).json()["id"]
    bob = c.post("/api/contacts", json={"name": "Bob", "organization_id": b}).json()["id"]
    loner = c.post("/api/contacts", json={"name": "Lone"}).json()["id"]
    deal = c.post(
        "/api/deals",
        json={
            "name": "Order",
            "organization_id": a,
            "contact_id": ann,
            "stage": "new",
            "value_cents": 1000,
            "probability": 10,
            "close_date": "2026-12-01",
        },
    ).json()["id"]
    return {"c": c, "a": a, "ann": ann, "bob": bob, "loner": loner, "deal": deal}


def log(c, **kw):
    body = {"kind": "note", "description": "Something", "happened_at": f"{TODAY}T00:00", **kw}
    return c.post("/api/activities", json=body)


@pytest.mark.parametrize("case", api_rules("activity"), ids=lambda c: f"{c['field']}={c['api']!r}")
def test_rules_from_cases(world, check_rule, case):
    check_rule(world["c"], "/api/activities", case, links={"$deal": world["deal"]})


def test_needs_a_contact_or_a_deal(world):
    r = log(world["c"])
    assert r.status_code == 422 and r.json()["error"]["fields"] == {
        "deal_id": "Link this to a contact or a deal"
    }
    assert log(world["c"], contact_id=world["loner"]).status_code == 201
    assert log(world["c"], deal_id=world["deal"]).status_code == 201


def test_contact_must_be_at_the_deals_organization_when_both_given(world):
    c = world["c"]
    r = log(c, contact_id=world["bob"], deal_id=world["deal"])
    assert r.status_code == 422 and r.json()["error"]["fields"] == {
        "contact_id": "This contact isn't at the deal's organization"
    }
    assert log(c, contact_id=world["loner"], deal_id=world["deal"]).status_code == 422
    assert log(c, contact_id=world["ann"], deal_id=world["deal"]).status_code == 201


def test_when_it_happened_cannot_be_in_the_future(world):
    r = log(world["c"], deal_id=world["deal"], happened_at="2026-11-19T00:00")
    assert r.status_code == 422
    assert (
        r.json()["error"]["fields"]["happened_at"]
        == "This can't be in the future. Use a follow-up date for things still to do"
    )


def test_done_needs_a_follow_up_date_and_clearing_the_date_clears_done(world):
    c = world["c"]
    r = log(c, deal_id=world["deal"], follow_up_done=True)
    assert r.json()["error"]["fields"]["follow_up_done"] == "Add a follow-up date first"
    a = log(c, deal_id=world["deal"], follow_up_date="2026-11-20").json()
    assert (
        c.patch(f"/api/activities/{a['id']}/follow-up", json={"done": True}).json()[
            "follow_up_done"
        ]
        is True
    )
    assert (
        c.patch(f"/api/activities/{a['id']}/follow-up", json={"done": False}).json()[
            "follow_up_done"
        ]
        is False
    )
    c.patch(f"/api/activities/{a['id']}/follow-up", json={"done": True})
    body = {
        "kind": "note",
        "description": "Something",
        "happened_at": f"{TODAY}T00:00",
        "deal_id": world["deal"],
        "follow_up_date": None,
    }
    cleared = c.put(f"/api/activities/{a['id']}", json=body).json()
    assert cleared["follow_up_date"] is None and cleared["follow_up_done"] is False
    plain = log(c, deal_id=world["deal"]).json()
    r = c.patch(f"/api/activities/{plain['id']}/follow-up", json={"done": True})
    assert (
        r.status_code == 422
        and r.json()["error"]["fields"]["follow_up_done"] == "Add a follow-up date first"
    )


def test_timelines_are_newest_first_and_both_links_show_in_both(world):
    c = world["c"]
    old = log(c, deal_id=world["deal"], description="Older", happened_at="2026-11-01T09:00").json()
    both = log(
        c,
        deal_id=world["deal"],
        contact_id=world["ann"],
        description="Both",
        happened_at="2026-11-10T09:00",
    ).json()
    contact_only = log(
        c, contact_id=world["ann"], description="Contact only", happened_at="2026-11-05T09:00"
    ).json()
    deal_tl = [a["id"] for a in c.get(f"/api/activities?deal_id={world['deal']}").json()]
    contact_tl = [a["id"] for a in c.get(f"/api/activities?contact_id={world['ann']}").json()]
    assert deal_tl == [both["id"], old["id"]]
    assert contact_tl == [both["id"], contact_only["id"]]
    entry = c.get(f"/api/activities?deal_id={world['deal']}").json()[0]
    assert (
        entry["contact_name"] == "Ann"
        and entry["deal_name"] == "Order"
        and entry["organization_name"] == "Alpha"
    )


def test_timeline_includes_stage_changes(world):
    c = world["c"]
    c.post(f"/api/deals/{world['deal']}/move", json={"stage": "qualified", "index": 0})
    tl = c.get(f"/api/activities?deal_id={world['deal']}").json()
    assert tl[0]["kind"] == "stage_change" and tl[0]["description"] == "Moved from New to Qualified"
    assert tl[0]["contact_id"] is None


def test_edit_and_delete(world):
    c = world["c"]
    a = log(c, deal_id=world["deal"]).json()
    body = {
        "kind": "call",
        "description": "Edited",
        "happened_at": f"{TODAY}T00:00",
        "deal_id": world["deal"],
        "contact_id": world["ann"],
    }
    r = c.put(f"/api/activities/{a['id']}", json=body)
    assert (
        r.status_code == 200
        and r.json()["kind"] == "call"
        and r.json()["contact_id"] == world["ann"]
    )
    assert c.delete(f"/api/activities/{a['id']}").status_code == 204
    assert c.put(f"/api/activities/{a['id']}", json=body).status_code == 404


def test_stage_changes_cannot_be_edited_or_deleted(world):
    c = world["c"]
    c.post(f"/api/deals/{world['deal']}/move", json={"stage": "qualified", "index": 0})
    entry = c.get(f"/api/activities?deal_id={world['deal']}").json()[0]
    body = {
        "kind": "note",
        "description": "Hacked",
        "happened_at": f"{TODAY}T00:00",
        "deal_id": world["deal"],
    }
    for r in (
        c.put(f"/api/activities/{entry['id']}", json=body),
        c.delete(f"/api/activities/{entry['id']}"),
        c.patch(f"/api/activities/{entry['id']}/follow-up", json={"done": True}),
    ):
        assert r.status_code == 403 and r.json()["error"]["code"] == "read_only"
    r = c.post("/api/activities", json={**body, "kind": "stage_change"})
    assert r.status_code == 422 and r.json()["error"]["fields"]["kind"] == "Choose a type"


def test_orphans_can_still_be_edited_and_stay_in_the_full_list(world):
    c = world["c"]
    a = log(
        c, contact_id=world["loner"], description="Lonely note", follow_up_date="2026-11-17"
    ).json()
    c.delete(f"/api/contacts/{world['loner']}")
    orphan = next(x for x in c.get("/api/activities").json() if x["id"] == a["id"])
    assert orphan["contact_id"] is None and orphan["contact_deleted"] is True
    body = {
        "kind": "note",
        "description": "Still here",
        "happened_at": f"{TODAY}T00:00",
        "follow_up_date": "2026-11-17",
    }
    assert c.put(f"/api/activities/{a['id']}", json=body).status_code == 200
    assert c.patch(f"/api/activities/{a['id']}/follow-up", json={"done": True}).status_code == 200
    assert c.delete(f"/api/activities/{a['id']}").status_code == 204
