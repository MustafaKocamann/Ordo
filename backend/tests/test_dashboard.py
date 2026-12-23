"""Every dashboard figure against a small fixture worked out by hand (today = 2026-11-18)."""

from contextlib import contextmanager

import pytest
from sqlalchemy import event, insert

from conftest import TODAY
from ordo import db
from ordo.crm.tables import activities


@pytest.fixture
def fixture(empty_client):
    c = empty_client
    org = c.post("/api/organizations", json={"name": "Alpha"}).json()["id"]

    def deal(name, stage, value, prob, close):
        r = c.post(
            "/api/deals",
            json={
                "name": name,
                "organization_id": org,
                "stage": stage,
                "value_cents": value,
                "probability": prob,
                "close_date": close,
            },
        )
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def move(deal_id, stage):
        assert (
            c.post(f"/api/deals/{deal_id}/move", json={"stage": stage, "index": 0}).status_code
            == 200
        )

    d1 = deal("D1", "new", 100_000, 10, "2027-01-10")  # all the way to Won, today
    for s in ("qualified", "proposal", "negotiation", "won"):
        move(d1, s)
    d2 = deal("D2", "new", 50_000, 10, "2027-01-10")  # Qualified, then Lost today
    move(d2, "qualified")
    move(d2, "lost")
    d3 = deal("D3", "proposal", 30_000, 60, "2026-12-10")  # created at a later stage, open
    deal("D4", "new", 12_345, 10, "2026-11-01")  # open and late; expected 1,234.5 → 1,235 cents
    deal("D5", "won", 200_000, 100, "2026-06-15")  # won in June, no history
    deal("D6", "lost", 1_000, 0, "2025-10-10")  # lost before the period

    def log(**kw):
        body = {
            "kind": "call",
            "description": "x",
            "happened_at": "2026-11-17T09:00",
            "deal_id": d3,
            **kw,
        }
        assert c.post("/api/activities", json=body).status_code == 201

    log(description="Overdue", follow_up_date="2026-11-10")
    log(description="Done already", follow_up_date="2026-11-09", follow_up_done=True)
    log(description="Due today", follow_up_date=TODAY)
    log(description="Upcoming", follow_up_date="2026-11-25")
    log(description="Further out", follow_up_date="2026-12-20")
    for i in range(6):
        log(description=f"Older {i}", happened_at=f"2026-10-0{i + 1}T09:00")
    return c


def get(c, period="last_12_months"):
    r = c.get(f"/api/dashboard?period={period}")
    assert r.status_code == 200, r.text
    return r.json()


def test_headline_figures(fixture):
    d = get(fixture)
    assert d["revenue_won_cents"] == 300_000
    assert d["deals_won"] == 2
    assert d["deals_lost"] == 1  # D6 closed before the period
    assert d["win_rate_percent"] == 67  # 2 of 3, rounded half up
    assert d["open"]["count"] == 2
    assert d["open"]["value_cents"] == 42_345
    assert d["open"]["expected_cents"] == 18_000 + 1_235
    assert d["open"]["late_count"] == 1
    assert d["overdue_count"] == 1


def test_open_pipeline_by_stage(fixture):
    by_stage = {s["stage"]: s for s in get(fixture)["open"]["by_stage"]}
    assert list(by_stage) == ["new", "qualified", "proposal", "negotiation"]
    assert by_stage["new"] == {
        "stage": "new",
        "count": 1,
        "value_cents": 12_345,
        "expected_cents": 1_235,
    }
    assert by_stage["proposal"]["value_cents"] == 30_000
    assert by_stage["qualified"]["count"] == 0


def test_monthly_series_for_each_period(fixture):
    d12 = get(fixture)
    assert d12["months"][0]["month"] == "2025-12"
    assert d12["months"][-1]["month"] == "2026-11"
    months = {m["month"]: m for m in d12["months"]}
    assert months["2026-11"] == {
        "month": "2026-11",
        "revenue_cents": 100_000,
        "won": 1,
        "lost": 1,
        "expected_cents": 1_235,
        "future": False,
    }
    assert months["2026-06"]["revenue_cents"] == 200_000 and months["2026-06"]["won"] == 1

    d6 = get(fixture, "last_6_months")
    assert [m["month"] for m in d6["months"]] == [
        "2026-06",
        "2026-07",
        "2026-08",
        "2026-09",
        "2026-10",
        "2026-11",
    ]
    assert d6["revenue_won_cents"] == 300_000

    year = get(fixture, "calendar_year")
    assert len(year["months"]) == 12 and year["months"][0]["month"] == "2026-01"
    december = year["months"][11]
    assert december["future"] is True and december["revenue_cents"] == 0
    assert december["expected_cents"] == 18_000  # D3, open, closing in December


def test_funnel_from_stage_history(fixture):
    f = {s["stage"]: s for s in get(fixture)["funnel"]}
    # D1 reached Won; D2 reached Qualified (then lost); D3 was created at Proposal;
    # D4 is at New; D5 was created Won; D6 was created Lost (counted at New).
    assert [f[s]["count"] for s in ("new", "qualified", "proposal", "negotiation", "won")] == [
        6,
        4,
        3,
        2,
        2,
    ]
    assert f["new"]["value_cents"] == 393_345
    assert f["qualified"]["value_cents"] == 380_000
    assert f["proposal"]["value_cents"] == 330_000
    assert f["negotiation"]["value_cents"] == 300_000
    assert f["won"]["value_cents"] == 300_000
    assert [
        f[s]["moved_on_percent"] for s in ("new", "qualified", "proposal", "negotiation", "won")
    ] == [67, 75, 67, 100, None]


def test_follow_up_groups(fixture):
    groups = get(fixture)["follow_ups"]
    assert [a["description"] for a in groups["overdue"]] == ["Overdue"]
    assert [a["description"] for a in groups["today"]] == ["Due today"]
    assert [a["description"] for a in groups["upcoming"]] == ["Upcoming"]
    assert groups["overdue"][0]["deal_name"] == "D3"


def test_recent_activity_order_and_limit(fixture):
    recent = get(fixture)["recent"]
    assert len(recent) == 10
    times = [a["happened_at"] for a in recent]
    assert times == sorted(times, reverse=True)
    # The six stage changes happened today, so they lead.
    assert [a["kind"] for a in recent[:6]] == ["stage_change"] * 6
    assert recent[0]["description"] == "Moved from Qualified to Lost"


def test_no_closed_deals_means_no_win_rate(empty_client):
    d = get(empty_client)
    assert d["win_rate_percent"] is None
    assert d["revenue_won_cents"] == 0 and d["open"]["count"] == 0
    assert all(f["count"] == 0 for f in d["funnel"])


def test_unknown_period_is_refused(empty_client):
    assert empty_client.get("/api/dashboard?period=forever").status_code == 422


def test_the_figures_come_from_one_moment_even_when_a_save_lands_between_reads(fixture):
    """A teammate's save that lands while the dashboard is reading shows in none of its parts."""
    eng = db.engine()
    written = []

    def save_between_reads(_conn, _cursor, statement, *_):
        # Right after the dashboard's first read, the deals, and before its others.
        if written or "FROM deals" not in statement:
            return
        written.append(True)
        with db.write() as conn:
            conn.execute(
                insert(activities).values(
                    company_id=1,
                    kind="note",
                    description="Saved between the reads",
                    happened_at="2026-11-18T12:00",
                    created_at="2026-11-18T12:00:00",
                    updated_at="2026-11-18T12:00:00",
                )
            )

    event.listen(eng, "after_cursor_execute", save_between_reads)
    try:
        recent = get(fixture)["recent"]
    finally:
        event.remove(eng, "after_cursor_execute", save_between_reads)
    assert written
    assert "Saved between the reads" not in [a["description"] for a in recent]
    assert "Saved between the reads" in [a["description"] for a in get(fixture)["recent"]]


def test_every_dashboard_query_runs_in_one_read_transaction(fixture, monkeypatch):
    """SQLite reads from one moment anyway; on Postgres only db.read() makes it so (test_db.py)."""
    reads = []
    original = db.read

    @contextmanager
    def watched():
        with original() as conn:
            reads.append(conn)
            yield conn

    monkeypatch.setattr(db, "read", watched)
    eng = db.engine()
    crm_queries = []

    def record(conn, _cursor, statement, *_):
        if "FROM deals" in statement or "FROM activities" in statement:
            crm_queries.append(conn)

    event.listen(eng, "before_cursor_execute", record)
    try:
        get(fixture)
    finally:
        event.remove(eng, "before_cursor_execute", record)
    assert len(reads) == 1
    assert crm_queries and all(conn is reads[0] for conn in crm_queries)
