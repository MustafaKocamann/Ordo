import tempfile
import uuid
from datetime import date, timedelta
from itertools import pairwise
from pathlib import Path

import pytest
from sqlalchemy import select

from ordo import db, seed
from ordo.crm.deals import OPEN_STAGES, STAGE_KEYS
from ordo.crm.tables import activities, contacts, deals, organizations

TODAY = date(2026, 11, 18)


def dump(e):
    with e.connect() as c:
        return {
            t.name: [dict(r._mapping) for r in c.execute(select(t).order_by(t.c.id))]
            for t in (organizations, contacts, deals, activities)
        }


@pytest.fixture(scope="module")
def data():
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    e = db.make_engine(path)
    db.rebuild(e, seed.build)
    yield dump(e), e
    e.dispose()
    for s in ("", "-wal", "-shm"):
        Path(str(path) + s).unlink(missing_ok=True)


def test_amounts(data):
    d, _ = data
    assert len(d["organizations"]) == 20
    assert len(d["contacts"]) == 60
    assert len(d["deals"]) == 80
    manual = [a for a in d["activities"] if a["kind"] != "stage_change"]
    assert 120 <= len(manual) <= 200
    assert {a["kind"] for a in manual} == {"note", "call", "email"}


def test_every_stage_and_late_deals(data):
    d, _ = data
    assert {x["stage"] for x in d["deals"]} == set(STAGE_KEYS)
    late = [
        x for x in d["deals"] if x["stage"] in OPEN_STAGES and x["close_date"] < TODAY.isoformat()
    ]
    assert 6 <= len(late) <= 8
    for x in d["deals"]:
        assert 200_000 <= x["value_cents"] <= 25_000_000


def test_follow_ups(data):
    d, _ = data
    t = TODAY.isoformat()
    soon = (TODAY + timedelta(days=14)).isoformat()
    open_fu = [a for a in d["activities"] if a["follow_up_date"] and not a["follow_up_done"]]
    assert len([a for a in open_fu if a["follow_up_date"] < t]) == 5
    assert len([a for a in open_fu if a["follow_up_date"] == t]) == 2
    assert len([a for a in open_fu if t < a["follow_up_date"] <= soon]) == 6
    assert len([a for a in d["activities"] if a["follow_up_done"]]) == 12


def test_links_are_consistent_and_nothing_is_orphaned(data):
    d, _ = data
    contact_org = {c["id"]: c["organization_id"] for c in d["contacts"]}
    deal_org = {x["id"]: x["organization_id"] for x in d["deals"]}
    for x in d["deals"]:
        assert x["organization_id"] is not None
        if x["contact_id"]:
            assert contact_org[x["contact_id"]] == x["organization_id"]
    for a in d["activities"]:
        assert a["contact_id"] or a["deal_id"]
        if a["contact_id"] and a["deal_id"]:
            assert contact_org[a["contact_id"]] == deal_org[a["deal_id"]]
        assert a["happened_at"] < TODAY.isoformat()
        assert not a["contact_deleted"] and not a["deal_deleted"]
    assert 2 <= sum(1 for c in d["contacts"] if c["organization_id"] is None) <= 3
    orgs_with_deals = {x["organization_id"] for x in d["deals"]}
    assert len([o for o in d["organizations"] if o["id"] not in orgs_with_deals]) == 1


def test_stage_history_matches_each_deal(data):
    d, _ = data
    for x in d["deals"]:
        steps = sorted(
            (a for a in d["activities"] if a["kind"] == "stage_change" and a["deal_id"] == x["id"]),
            key=lambda a: (a["happened_at"], a["id"]),
        )
        if not steps:
            assert x["stage"] in ("new", "qualified")
            continue
        assert steps[-1]["to_stage"] == x["stage"]
        assert steps[0]["from_stage"] in ("new", "qualified")
        for a, b in pairwise(steps):
            assert a["to_stage"] == b["from_stage"]
        assert all(s["description"].startswith("Moved from ") for s in steps)


def test_positions_are_numbered_per_column(data):
    d, _ = data
    for stage in STAGE_KEYS:
        column = sorted(x["position"] for x in d["deals"] if x["stage"] == stage)
        assert column == list(range(len(column)))


def test_closed_deals_spread_over_the_last_twelve_months(data):
    d, _ = data
    year_ago = (TODAY - timedelta(days=366)).isoformat()
    closed = [x for x in d["deals"] if x["stage"] in ("won", "lost")]
    assert all(year_ago <= x["close_date"] < TODAY.isoformat() for x in closed)
    months = {x["close_date"][:7] for x in closed if x["stage"] == "won"}
    assert len(months) == 12


def test_same_today_gives_the_same_data(data):
    d, _ = data
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    e = db.make_engine(path)
    try:
        db.rebuild(e, seed.build)
        again = dump(e)
    finally:
        e.dispose()
        for s in ("", "-wal", "-shm"):
            Path(str(path) + s).unlink(missing_ok=True)
    assert again == d
