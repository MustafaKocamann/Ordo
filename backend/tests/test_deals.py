import json

import pytest
from sqlalchemy import select

from conftest import TODAY, api_rules
from ordo import db
from ordo.crm.deals import STAGES, expected_cents
from ordo.crm.tables import activities, deals
from ordo.settings import ROOT

CASES = json.loads((ROOT / "shared" / "cases.json").read_text(encoding="utf-8"))


@pytest.fixture
def org(empty_client):
    """Two organizations with a contact each, on an empty database."""
    c = empty_client
    a = c.post("/api/organizations", json={"name": "Alpha"}).json()
    b = c.post("/api/organizations", json={"name": "Beta"}).json()
    ca = c.post("/api/contacts", json={"name": "Ann", "organization_id": a["id"]}).json()
    cb = c.post("/api/contacts", json={"name": "Bob", "organization_id": b["id"]}).json()
    return {"client": c, "a": a["id"], "b": b["id"], "ann": ca["id"], "bob": cb["id"]}


def new_deal(c, org_id, **kw):
    body = {
        "name": "Order",
        "organization_id": org_id,
        "stage": "new",
        "value_cents": 100000,
        "probability": 10,
        "close_date": "2026-12-01",
        **kw,
    }
    r = c.post("/api/deals", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def put(c, deal, **changes):
    body = {
        k: deal[k]
        for k in (
            "name",
            "organization_id",
            "contact_id",
            "stage",
            "value_cents",
            "probability",
            "close_date",
        )
    }
    body.update(changes)
    return c.put(f"/api/deals/{deal['id']}", json=body)


def stage_changes(deal_id):
    with db.engine().connect() as conn:
        return conn.execute(
            select(activities.c.from_stage, activities.c.to_stage, activities.c.contact_id)
            .where(activities.c.deal_id == deal_id, activities.c.kind == "stage_change")
            .order_by(activities.c.id)
        ).all()


# Rules


@pytest.mark.parametrize("case", api_rules("deal"), ids=lambda c: f"{c['field']}={c['api']!r}")
def test_rules_from_cases(org, check_rule, case):
    check_rule(org["client"], "/api/deals", case, links={"$org": org["a"]})


def test_organization_required_and_must_exist(org):
    c = org["client"]
    r = c.post(
        "/api/deals",
        json={
            "name": "X",
            "stage": "new",
            "value_cents": 1,
            "probability": 10,
            "close_date": "2026-12-01",
        },
    )
    assert r.json()["error"]["fields"]["organization_id"] == "Choose an organization"
    r = c.post(
        "/api/deals",
        json={
            "name": "X",
            "organization_id": 999,
            "stage": "new",
            "value_cents": 1,
            "probability": 10,
            "close_date": "2026-12-01",
        },
    )
    assert r.status_code == 422 and "organization_id" in r.json()["error"]["fields"]


def test_main_contact_must_be_at_the_deals_organization(org):
    c = org["client"]
    r = c.post(
        "/api/deals",
        json={
            "name": "X",
            "organization_id": org["a"],
            "contact_id": org["bob"],
            "stage": "new",
            "value_cents": 1,
            "probability": 10,
            "close_date": "2026-12-01",
        },
    )
    assert r.status_code == 422
    assert r.json()["error"]["fields"] == {
        "contact_id": "This contact isn't at the deal's organization"
    }
    assert new_deal(c, org["a"], contact_id=org["ann"])["contact_name"] == "Ann"


def test_same_organization_is_checked_only_when_a_link_changes(org):
    c = org["client"]
    deal = new_deal(c, org["a"], contact_id=org["ann"])
    # Ann moves to Beta months later; an unrelated edit to the deal still saves.
    c.put(f"/api/contacts/{org['ann']}", json={"name": "Ann", "organization_id": org["b"]})
    assert put(c, deal, value_cents=200000).status_code == 200
    # Changing the contact link checks again.
    r = put(c, deal, contact_id=org["bob"])
    assert (
        r.status_code == 422
        and r.json()["error"]["fields"]["contact_id"]
        == "This contact isn't at the deal's organization"
    )


def test_deal_whose_organization_was_deleted_needs_one_on_next_edit(org):
    c = org["client"]
    deal = new_deal(c, org["a"])
    c.delete(f"/api/organizations/{org['a']}")
    deal = c.get(f"/api/deals/{deal['id']}").json()
    assert deal["organization_id"] is None
    r = put(c, deal, name="Renamed")
    assert (
        r.status_code == 422
        and r.json()["error"]["fields"]["organization_id"] == "Choose an organization"
    )
    assert put(c, deal, name="Renamed", organization_id=org["b"]).status_code == 200


def test_is_late_only_for_open_deals_before_today(org):
    c = org["client"]
    assert new_deal(c, org["a"], close_date="2026-11-17")["is_late"] is True
    assert new_deal(c, org["a"], close_date=TODAY)["is_late"] is False
    assert (
        new_deal(c, org["a"], stage="won", probability=100, close_date="2026-11-01")["is_late"]
        is False
    )


def test_list_has_names_and_expected_revenue(org):
    c = org["client"]
    new_deal(c, org["a"], contact_id=org["ann"], value_cents=12345, probability=10)
    row = c.get("/api/deals").json()[0]
    assert row["organization_name"] == "Alpha" and row["contact_name"] == "Ann"
    assert row["expected_cents"] == 1235


# Stages


def test_stage_order_and_default_probabilities(empty_client):
    r = empty_client.get("/api/stages")
    assert r.status_code == 200
    assert [(s["key"], s["probability"], s["open"]) for s in r.json()] == [
        ("new", 10, True),
        ("qualified", 30, True),
        ("proposal", 60, True),
        ("negotiation", 80, True),
        ("won", 100, False),
        ("lost", 0, False),
    ]
    assert r.json() == STAGES


def test_stage_change_sets_default_probability_unless_changed_in_the_same_save(org):
    c = org["client"]
    deal = new_deal(c, org["a"], probability=25)
    deal = put(c, deal, stage="proposal").json()
    assert deal["probability"] == 60
    deal = put(c, deal, stage="negotiation", probability=75).json()
    assert deal["probability"] == 75
    # A probability set by hand is kept when the stage doesn't change.
    assert put(c, deal, probability=70).json()["probability"] == 70


def test_won_or_lost_sets_close_date_to_today_unless_changed_in_the_same_save(org):
    c = org["client"]
    deal = new_deal(c, org["a"], close_date="2027-02-01")
    won = put(c, deal, stage="won").json()
    assert won["close_date"] == TODAY and won["probability"] == 100
    other = new_deal(c, org["a"], close_date="2027-02-01")
    lost = put(c, other, stage="lost", close_date="2026-11-10").json()
    assert lost["close_date"] == "2026-11-10" and lost["probability"] == 0
    # Moving back out of Won keeps the date, which can make the deal late at once.
    back = put(c, won, stage="negotiation", close_date=won["close_date"]).json()
    assert back["close_date"] == TODAY


def test_one_stage_change_entry_per_change(org):
    c = org["client"]
    deal = new_deal(c, org["a"], contact_id=org["ann"])
    deal = put(c, deal, stage="qualified").json()
    deal = put(c, deal, name="Renamed").json()
    put(c, deal, stage="proposal")
    assert stage_changes(deal["id"]) == [
        ("new", "qualified", None),
        ("qualified", "proposal", None),
    ]
    timeline = c.get(f"/api/activities?deal_id={deal['id']}").json()
    assert timeline[0]["description"] == "Moved from Qualified to Proposal"


# Move


def column(c, stage):
    return [d["id"] for d in c.get("/api/deals").json() if d["stage"] == stage]


def positions(stage):
    with db.engine().connect() as conn:
        return (
            conn.execute(
                select(deals.c.position).where(deals.c.stage == stage).order_by(deals.c.position)
            )
            .scalars()
            .all()
        )


def test_new_deals_go_to_the_top(org):
    c = org["client"]
    first = new_deal(c, org["a"])
    second = new_deal(c, org["a"])
    assert column(c, "new") == [second["id"], first["id"]]
    assert positions("new") == [0, 1]


def test_move_within_a_column(org):
    c = org["client"]
    ids = [new_deal(c, org["a"], name=f"D{i}")["id"] for i in range(4)][::-1]  # top first
    r = c.post(f"/api/deals/{ids[0]}/move", json={"stage": "new", "index": 2})
    assert r.status_code == 200
    expected = [ids[1], ids[2], ids[0], ids[3]]
    assert r.json()["columns"] == {"new": expected}
    assert column(c, "new") == expected
    assert positions("new") == [0, 1, 2, 3]
    c.post(f"/api/deals/{ids[3]}/move", json={"stage": "new", "index": 0})
    assert column(c, "new")[0] == ids[3]
    assert stage_changes(ids[0]) == []


def test_move_across_columns_renumbers_both_and_applies_stage_rules(org):
    c = org["client"]
    new_ids = [new_deal(c, org["a"], name=f"N{i}")["id"] for i in range(3)][::-1]
    prop_ids = [
        new_deal(c, org["a"], name=f"P{i}", stage="proposal", probability=60)["id"]
        for i in range(2)
    ][::-1]
    r = c.post(f"/api/deals/{new_ids[1]}/move", json={"stage": "proposal", "index": 1}).json()
    assert r["columns"] == {
        "proposal": [prop_ids[0], new_ids[1], prop_ids[1]],
        "new": [new_ids[0], new_ids[2]],
    }
    assert r["deal"]["stage"] == "proposal" and r["deal"]["probability"] == 60
    assert positions("proposal") == [0, 1, 2] and positions("new") == [0, 1]
    assert stage_changes(new_ids[1]) == [("new", "proposal", None)]
    won = c.post(f"/api/deals/{new_ids[0]}/move", json={"stage": "won", "index": 99}).json()["deal"]
    assert won["close_date"] == TODAY and won["probability"] == 100


def test_move_to_a_missing_deal_or_bad_stage(org):
    c = org["client"]
    assert c.post("/api/deals/999/move", json={"stage": "new", "index": 0}).status_code == 404
    d = new_deal(c, org["a"])
    assert (
        c.post(f"/api/deals/{d['id']}/move", json={"stage": "closed", "index": 0}).status_code
        == 422
    )


# Rounding


@pytest.mark.parametrize("case", CASES["rounding"], ids=lambda c: c["why"])
def test_expected_cents_matches_every_rounding_case(case):
    assert expected_cents(case["value_cents"], case["probability"]) == case["expected_cents"]


def test_half_a_cent_rounds_up():
    assert expected_cents(12345, 10) == 1235


def test_column_totals_add_up_exactly_to_the_board_total(client):
    rows = client.get("/api/deals").json()
    open_rows = [d for d in rows if d["stage"] in ("new", "qualified", "proposal", "negotiation")]
    by_column = {}
    for d in open_rows:
        assert d["expected_cents"] == expected_cents(d["value_cents"], d["probability"])
        by_column[d["stage"]] = by_column.get(d["stage"], 0) + d["expected_cents"]
    assert sum(by_column.values()) == sum(d["expected_cents"] for d in open_rows)


def test_large_values_stay_exact(org):
    d = new_deal(org["client"], org["a"], value_cents=999_999_999_999, probability=33)
    assert d["expected_cents"] == 330_000_000_000 and d["value_cents"] == 999_999_999_999


# Delete


def test_delete_keeps_activities_with_deal_deleted_set(org):
    c = org["client"]
    deal = new_deal(c, org["a"], contact_id=org["ann"])
    put(c, deal, stage="qualified")
    c.post(
        "/api/activities",
        json={
            "kind": "call",
            "description": "Called",
            "happened_at": f"{TODAY}T00:00",
            "deal_id": deal["id"],
            "contact_id": org["ann"],
        },
    )
    c.post(
        "/api/activities",
        json={
            "kind": "note",
            "description": "Noted",
            "happened_at": f"{TODAY}T00:00",
            "deal_id": deal["id"],
        },
    )
    impact = c.get(f"/api/deals/{deal['id']}/delete-impact").json()
    assert impact == {"activities": 3, "activities_on_contacts": 1, "activities_dashboard_only": 2}
    assert c.delete(f"/api/deals/{deal['id']}").status_code == 204
    assert c.get(f"/api/deals/{deal['id']}").status_code == 404
    with db.engine().connect() as conn:
        rows = conn.execute(select(activities).where(activities.c.deal_deleted == 1)).all()
    assert len(rows) == 3 and all(r.deal_id is None for r in rows)
    assert positions("new") == []


def test_the_stage_list_is_written_only_in_deals_py():
    """spec: Stages. A list of three or more stage keys anywhere else is a second copy that can drift."""
    import ast

    keys = {s["key"] for s in STAGES}
    found = []
    for path in (ROOT / "backend" / "ordo").rglob("*.py"):
        if path.name == "deals.py" and path.parent.name == "crm":
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, (ast.List, ast.Tuple, ast.Set)):
                items = [
                    e.value
                    for e in node.elts
                    if isinstance(e, ast.Constant) and isinstance(e.value, str)
                ]
                if len(items) >= 3 and len(items) == len(node.elts) and set(items) <= keys:
                    found.append(f"{path.relative_to(ROOT)}:{node.lineno} {items}")
    assert found == []


def _log(c, deal_id, happened_at, follow_up_date=None, done=False):
    body = {
        "kind": "call",
        "description": "Called",
        "happened_at": happened_at,
        "deal_id": deal_id,
        "follow_up_date": follow_up_date,
        "follow_up_done": done,
    }
    r = c.post("/api/activities", json=body)
    assert r.status_code == 201, r.text


def test_a_deal_carries_its_next_step_and_its_last_activity(org):
    """Salesperson ideas 1 and 2: the next open follow-up, and the day of the latest activity."""
    c = org["client"]
    d = new_deal(c, org["a"])
    fresh = c.get(f"/api/deals/{d['id']}").json()
    assert fresh["next_follow_up"] is None
    assert fresh["last_activity_on"] == TODAY  # no activity yet: the day it was created

    _log(c, d["id"], "2026-10-01T09:00", follow_up_date="2026-11-30")
    _log(c, d["id"], "2026-10-20T09:00", follow_up_date="2026-11-25")
    _log(c, d["id"], "2026-11-02T09:00", follow_up_date="2026-11-20", done=True)
    _log(c, d["id"], "2026-11-01T09:00")
    other = new_deal(c, org["b"])
    _log(c, other["id"], "2026-11-17T09:00", follow_up_date="2026-11-19")

    got = c.get(f"/api/deals/{d['id']}").json()
    assert (
        got["next_follow_up"] == "2026-11-25"
    )  # the earliest not done; the done one doesn't count
    assert got["last_activity_on"] == "2026-11-02"
    listed = {x["id"]: x for x in c.get("/api/deals").json()}
    assert listed[d["id"]]["next_follow_up"] == "2026-11-25"
    assert listed[other["id"]]["next_follow_up"] == "2026-11-19"
