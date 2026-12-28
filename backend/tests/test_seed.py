import shutil
import tempfile
import uuid
from datetime import date, timedelta
from itertools import pairwise
from pathlib import Path

# Loaded at collection: Alembic takes most of a second to import here, which would otherwise
# count against the first test that takes the Postgres path.
import alembic.command  # noqa: F401
import pytest
from sqlalchemy import event, insert, select
from test_books_checks import the_books_hold

from conftest import company_rows, links_across_companies
from ordo import auth, db, seed
from ordo.billing.tables import bills, invoice_lines, invoices, quote_lines, quotes
from ordo.companies import companies, memberships
from ordo.crm.deals import OPEN_STAGES, STAGE_KEYS
from ordo.crm.tables import activities, contacts, deals, organizations, products

TODAY = date(2026, 11, 18)


def dump(e):
    with e.connect() as c:
        return {
            t.name: [dict(r._mapping) for r in c.execute(select(t).order_by(t.c.id))]
            for t in (organizations, contacts, deals, products, activities)
            + (quotes, quote_lines, invoices, invoice_lines, bills)
        }


@pytest.fixture(scope="module")
def data():
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    e = db.make_engine(f"sqlite:///{path}")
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
    assert len(d["products"]) == 16
    assert sum(p["archived"] for p in d["products"]) == 3
    assert (len(d["quotes"]), len(d["invoices"]), len(d["bills"])) == (10, 30, 50)


def test_billing_documents_go_to_a_contact_at_their_organization(data):
    d, _ = data
    org_of = {c["id"]: c["organization_id"] for c in d["contacts"]}
    for doc in d["quotes"] + d["invoices"]:
        assert org_of[doc["contact_id"]] == doc["organization_id"]
        assert doc["created_at"][:10] == doc["issue_date"]
    for invoice in d["invoices"]:
        if invoice["quote_id"]:
            quote = d["quotes"][invoice["quote_id"] - 1]
            assert (quote["status"], quote["organization_id"]) == (
                "accepted",
                invoice["organization_id"],
            )
    assert all(line["quantity"] >= 1 for line in d["quote_lines"] + d["invoice_lines"])


def test_billing_dates_are_in_order_and_payments_in_the_past(data):
    d, _ = data
    today = TODAY.isoformat()
    for quote in d["quotes"]:
        assert quote["issue_date"] <= quote["expiry_date"]
    for doc in d["invoices"] + d["bills"]:
        start = doc.get("issue_date") or doc["bill_date"]
        assert start <= doc["due_date"]
        assert doc["paid_on"] is None or start <= doc["paid_on"] <= today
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


def test_the_sample_company_and_its_local_members(data):
    _, e = data
    with e.connect() as conn:
        assert conn.execute(select(companies.c.id, companies.c.name)).all() == [
            (seed.SAMPLE_COMPANY_ID, seed.SAMPLE_COMPANY)
        ]
        members = conn.execute(select(memberships.c.company_id, memberships.c.email_key)).all()
        assert sorted(members) == [(1, auth.AYSE.email), (1, auth.SAM.email)]
        assert links_across_companies(conn) == []
        for table in (organizations, contacts, deals, activities, products, quotes, invoices):
            ids = conn.execute(select(table.c.company_id).distinct()).scalars().all()
            assert ids == [seed.SAMPLE_COMPANY_ID], table.name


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


@pytest.mark.parametrize("month", range(1, 13))
def test_month_start_crosses_year_ends_both_ways(month):
    """December once crashed the first start: next month's start was month 13."""
    today = date(2026, month, 15)
    for offset in range(-2, 14):
        total = today.year * 12 + (today.month - 1) - offset
        assert seed._month_start(today, offset) == date(total // 12, total % 12 + 1, 1)


@pytest.mark.parametrize("month", range(1, 13))
def test_deals_can_be_built_on_any_day_of_the_year(month):
    today = date(2026, month, 3)
    rows, _ = seed._deals(seed.random.Random(1), today, {i: [i] for i in seed.SELLING_ORGS})
    closed = [r for r in rows if r["stage"] in ("won", "lost")]
    assert all(r["close_date"] < today.isoformat() for r in closed)


def test_same_today_gives_the_same_data(data):
    d, _ = data
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    e = db.make_engine(f"sqlite:///{path}")
    try:
        db.rebuild(e, seed.build)
        again = dump(e)
    finally:
        e.dispose()
        for s in ("", "-wal", "-shm"):
            Path(str(path) + s).unlink(missing_ok=True)
    assert again == d


# The session pooler's host is shared by every project in the region; the user names the project.
POOLER = "aws-0-eu-central-1.pooler.supabase.com"
REF = "abcdefghij"
QUESTION = (
    f"This replaces one company's data in Supabase project {REF} with the sample data, "
    "for everyone in it. Type the project ID to go on: "
)
WHICH = "Type the name of the company to reset: "
TEAM, KAYA = "The team's company", "Kaya Tekstil"


@pytest.fixture(scope="module")
def template():
    """A database holding two companies, the team's and Kaya's, each with a member and one
    organization, built once through the migrations (as on Postgres) and copied for each test,
    which is much quicker than building it each time."""
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    e = db.make_engine(f"sqlite:///{path}")
    with e.connect() as conn, conn.begin():
        db.migrate(conn)
    db.ensure_initialized(e, two_companies)
    e.dispose()
    yield path
    for s in ("", "-wal", "-shm"):
        Path(str(path) + s).unlink(missing_ok=True)


@pytest.fixture
def own_db(template, monkeypatch):
    """db.engine() on a database in its own temp folder, holding one organization of the team's."""
    folder = Path(tempfile.gettempdir()) / f"ordo-test-dir-{uuid.uuid4().hex[:8]}"
    folder.mkdir()
    path = folder / "ordo-test-seed.db"
    shutil.copyfile(template, path)
    db.dispose()
    monkeypatch.setenv("ORDO_DB_PATH", str(path))
    monkeypatch.setenv("ORDO_LOCAL", "")
    yield path
    db.dispose()
    for f in sorted(folder.rglob("*"), reverse=True):
        f.unlink() if f.is_file() else f.rmdir()
    folder.rmdir()


def two_companies(conn):
    stamp = "2026-11-18T09:00:00"
    times = {"created_at": stamp, "updated_at": stamp}
    conn.execute(
        insert(companies),
        [
            {"id": 1, "name": TEAM, "books_opened_at": stamp, **times},
            {"id": 2, "name": KAYA, "books_opened_at": stamp, **times},
        ],
    )
    conn.execute(
        insert(memberships),
        [
            {"company_id": 1, "email_key": auth.AYSE.email, "created_at": stamp},
            {"company_id": 2, "email_key": auth.LALE.email, "created_at": stamp},
        ],
    )
    conn.execute(
        insert(organizations),
        [
            {"company_id": 1, "name": "The team's own", "name_key": "the team's own", **times},
            {"company_id": 2, "name": "Kaya's own", "name_key": "kaya's own", **times},
        ],
    )


def org_names(company_id: int = 1):
    q = (
        select(organizations.c.name)
        .where(organizations.c.company_id == company_id)
        .order_by(organizations.c.id)
    )
    with db.engine().connect() as c:
        return list(c.execute(q).scalars())


def kayas_rows():
    with db.engine().connect() as c:
        return company_rows(c, 2)


@pytest.fixture
def on_postgres(own_db, monkeypatch):
    """The reset's Postgres path, on SQLite: is_postgres stubbed, the pooler's user and host in the
    engine's URL, SUPABASE_URL on the same project, and Postgres's advisory lock and sequence
    functions as no-ops."""
    e = db.engine()

    @event.listens_for(e, "connect")
    def _postgres_functions(dbapi_conn, _record):
        dbapi_conn.create_function("pg_advisory_xact_lock", 1, lambda key: None)
        dbapi_conn.create_function("pg_get_serial_sequence", 2, lambda t, c: f"{t}_{c}_seq")
        dbapi_conn.create_function("setval", 3, lambda seq, value, called: value)
        dbapi_conn.create_function("nextval", 1, lambda seq: 1)
        dbapi_conn.create_function("greatest", 2, max)

    monkeypatch.setattr(db, "is_postgres", lambda bind: True)
    pooler = e.url.set(drivername="postgresql+psycopg", username=f"postgres.{REF}", host=POOLER)
    monkeypatch.setattr(e, "url", pooler)
    monkeypatch.setenv("SUPABASE_URL", f"https://{REF}.supabase.co")
    return own_db


def answer(*replies):
    """An ask() that gives the replies in turn, raising one that's an exception."""
    asked = []

    def ask(question):
        asked.append(question)
        reply = replies[len(asked) - 1]
        if isinstance(reply, BaseException):
            raise reply
        return reply

    return ask, asked


@pytest.mark.parametrize(
    "reply", ["otherproject", POOLER, f"{REF}x", "", "yes", EOFError(), KeyboardInterrupt()]
)
def test_on_supabase_anything_but_the_project_id_changes_nothing(on_postgres, capsys, reply):
    ask, asked = answer(reply)
    assert seed.main([], ask=ask) == 1
    assert asked == [QUESTION]
    assert "Nothing was changed." in capsys.readouterr().out
    assert org_names() == ["The team's own"]


def test_on_supabase_another_project_in_supabase_url_changes_nothing_without_asking(
    on_postgres, monkeypatch, capsys
):
    monkeypatch.setenv("SUPABASE_URL", "https://otherproject.supabase.co")
    ask, asked = answer(REF)
    assert seed.main([], ask=ask) == 1
    assert asked == []
    out = capsys.readouterr().out
    assert f"DATABASE_URL is in project {REF}, but SUPABASE_URL is otherproject.supabase.co" in out
    assert "Nothing was changed." in out
    assert org_names() == ["The team's own"]


@pytest.mark.parametrize("reply", ["", "Kaya", "Nobody", EOFError(), KeyboardInterrupt()])
def test_on_supabase_a_name_of_no_company_changes_nothing(on_postgres, capsys, reply):
    before = kayas_rows()
    ask, asked = answer(REF, reply)
    assert seed.main([], ask=ask) == 1
    assert asked == [QUESTION, WHICH]
    out = capsys.readouterr().out
    assert f"  {KAYA} (1 member)\n  {TEAM} (1 member)" in out
    assert "Nothing was changed." in out
    assert org_names() == ["The team's own"]
    assert kayas_rows() == before


def test_on_supabase_two_companies_of_the_name_change_nothing(on_postgres, capsys):
    with db.engine().begin() as conn:
        conn.execute(companies.update().where(companies.c.id == 2).values(name=TEAM))
    ask, _ = answer(REF, TEAM)
    assert seed.main([], ask=ask) == 1
    assert "Nothing was changed." in capsys.readouterr().out
    assert org_names() == ["The team's own"]


def test_on_supabase_typing_the_project_id_and_a_name_resets_that_company_only(on_postgres, capsys):
    before = kayas_rows()
    ask, asked = answer(f"  {REF.upper()}  ", "  the TEAM's company ")
    assert seed.main([], ask=ask) == 0
    assert asked == [QUESTION, WHICH]
    assert "sample data restored" in capsys.readouterr().out
    assert len(org_names()) == 20
    assert kayas_rows() == before
    assert not (on_postgres.parent / "backups").exists()
    with db.engine().connect() as conn:
        # Its profile and members stay; the sample's ids are past those already taken.
        assert conn.execute(select(companies.c.name).where(companies.c.id == 1)).scalar() == TEAM
        members = select(memberships.c.email_key).where(memberships.c.company_id == 1)
        assert conn.execute(members).scalars().all() == [auth.AYSE.email]
        ids = select(organizations.c.id).where(organizations.c.company_id == 1)
        assert min(conn.execute(ids).scalars()) > 2
        assert links_across_companies(conn) == []
    the_books_hold()


def test_local_backs_up_and_resets_without_asking(own_db, monkeypatch, capsys):
    monkeypatch.setenv("ORDO_ENV", "")
    monkeypatch.delenv("DATABASE_URL", raising=False)

    def ask(question):
        raise AssertionError(f"--local must not ask: {question}")

    assert seed.main(["--local"], ask=ask) == 0
    out = capsys.readouterr().out
    assert len(org_names()) == 20
    # The whole file is rebuilt: the sample company only.
    with db.engine().connect() as conn:
        assert conn.execute(select(companies.c.name)).scalars().all() == [seed.SAMPLE_COMPANY]
    backups = list((own_db.parent / "backups").glob("ordo-test-seed-*.db"))
    assert len(backups) == 1
    assert str(backups[0]) in out
