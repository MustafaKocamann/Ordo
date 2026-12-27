"""Accepting an import: the server reads the text again with the accepted mapping, checks every
row by the areas' own rules, and writes the rows to add in one step, in the importer's company,
or writes nothing."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from ordo import auth, db
from ordo.crm.tables import contacts, deals, organizations, products
from ordo.imports import routes, save

FIXTURES = Path(__file__).parent / "fixtures" / "import"


def sample(name: str) -> str:
    return (FIXTURES / name).read_bytes().decode("utf-8")


@pytest.fixture(autouse=True)
def no_model(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)


def preview(client, text: str, **body) -> dict:
    r = client.post("/api/import/preview", json={"text": text, **body})
    assert r.status_code == 200, r.text
    return r.json()


def commit(client, text: str, mapping: dict, expected: int):
    return client.post(
        "/api/import/commit", json={"text": text, "mapping": mapping, "expected": expected}
    )


def accept(client, text: str, **body) -> dict:
    """Preview, then accept what the preview showed, as the screen does."""
    shown = preview(client, text, **body)
    r = commit(client, text, shown["mapping"], shown["counts"]["added"])
    assert r.status_code == 201, r.text
    return r.json()


def count(table, company_id: int | None = None) -> int:
    q = select(func.count()).select_from(table)
    if company_id is not None:
        q = q.where(table.c.company_id == company_id)
    with db.engine().connect() as conn:
        return conn.execute(q).scalar_one()


def everything() -> tuple[int, ...]:
    return tuple(count(t) for t in (organizations, contacts, deals, products))


# B-4: saved with their links, in the company, by the importer


def test_organizations_are_saved_in_the_company_as_added_by_the_importer(empty_client):
    result = accept(empty_client, sample("account.csv"))
    assert result["counts"] == {"added": 3, "skipped": 0, "invalid": 0}
    assert [(a["line"], a["name"]) for a in result["added"]] == [
        (2, "Kestrel Logistics"),
        (3, "Harbor & Pine"),
        (4, "Northwind Mills"),
    ]
    with db.engine().connect() as conn:
        saved = conn.execute(select(organizations).order_by(organizations.c.id)).mappings().all()
    assert [a["id"] for a in result["added"]] == [r["id"] for r in saved]
    first = saved[0]
    assert (first["company_id"], first["created_by"], first["updated_by"]) == (
        1,
        auth.AYSE.id,
        auth.AYSE.id,
    )
    assert (first["name_key"], first["website"]) == ("kestrel logistics", "https://kestrel.example")
    listed = empty_client.get("/api/organizations").json()
    assert {o["name"] for o in listed} == {"Kestrel Logistics", "Harbor & Pine", "Northwind Mills"}


def test_contacts_and_deals_link_to_the_organizations_imported_before_them(empty_client):
    accept(empty_client, sample("account.csv"))
    orgs = {o["name"]: o["id"] for o in empty_client.get("/api/organizations").json()}
    accept(empty_client, sample("contact.csv"))
    people = {c["name"]: c for c in empty_client.get("/api/contacts").json()}
    assert people["Mira Okafor"]["organization_id"] == orgs["Kestrel Logistics"]
    assert people["Tomas Reyes"]["organization_id"] == orgs["Harbor & Pine"]
    assert "Ada" not in people
    with db.engine().connect() as conn:
        keys = set(conn.execute(select(contacts.c.email_key)).scalars())
    assert keys == {"mira@kestrel.example", None}
    mapping = preview(empty_client, sample("opportunity.csv"))["mapping"]
    mapping["values"] = {"stage": {"Discovery": "qualified"}}
    r = commit(empty_client, sample("opportunity.csv"), mapping, 3)
    assert r.status_code == 201, r.text
    saved = {d["name"]: d for d in empty_client.get("/api/deals").json()}
    assert saved["Kestrel fleet tracking"]["organization_id"] == orgs["Kestrel Logistics"]
    assert (saved["Harbor shelving"]["stage"], saved["Harbor shelving"]["probability"]) == (
        "won",
        100,
    )
    assert saved["Mills pilot"]["value_cents"] == 120_050
    assert saved["Mills pilot"]["created_by"] == auth.AYSE.id


def test_imported_deals_go_to_the_top_of_their_column_in_the_files_order(empty_client):
    org = empty_client.post("/api/organizations", json={"name": "Kestrel"}).json()
    body = {"organization_id": org["id"], "stage": "new", "value_cents": 1, "probability": 10}
    old = empty_client.post("/api/deals", json={**body, "name": "Old", "close_date": "2027-01-01"})
    assert old.status_code == 201
    text = "Name,Organization,Stage,Value,Close date\nFirst,Kestrel,New,1,2027-01-01\n"
    text += "Second,Kestrel,New,1,2027-01-01\nElsewhere,Kestrel,Won,1,2027-01-01\n"
    accept(empty_client, text)
    rows = empty_client.get("/api/deals").json()
    column = sorted((d for d in rows if d["stage"] == "new"), key=lambda d: d["position"])
    assert [(d["name"], d["position"]) for d in column] == [
        ("First", 0),
        ("Second", 1),
        ("Old", 2),
    ]
    assert [d["position"] for d in rows if d["stage"] == "won"] == [0]


def test_products_are_saved_with_their_price_and_not_archived(empty_client):
    accept(empty_client, sample("pricebookentry.csv"))
    saved = empty_client.get("/api/products").json()
    assert {(p["name"], p["unit_price_cents"], p["archived"]) for p in saved} == {
        ("Route planner licence", 12_000, False),
        ("Installation day", 95_000, False),
    }


# B-5: a request changed after the preview can't break a rule or write outside the company


def test_a_commit_that_would_add_a_different_number_of_rows_writes_nothing(empty_client):
    shown = preview(empty_client, sample("account.csv"))
    # Someone adds one of the file's organizations between the preview and the commit.
    empty_client.post("/api/organizations", json={"name": "Harbor & Pine"})
    r = commit(empty_client, sample("account.csv"), shown["mapping"], 3)
    assert r.status_code == 409
    assert r.json()["error"] == {
        "code": "import_changed",
        "message": routes.CHANGED,
        "fields": {},
    }
    assert count(organizations) == 1


def test_a_mapping_outside_the_rules_or_rows_from_the_browser_are_refused(empty_client):
    mapping = preview(empty_client, sample("account.csv"))["mapping"]
    text = sample("account.csv")
    for body in (
        {
            "text": text,
            "mapping": {**mapping, "columns": [None, "name", "email", None, None, None]},
        },
        {"text": text, "mapping": {**mapping, "columns": ["name"]}},
        {"text": text, "mapping": mapping, "expected": 3, "rows": [{"name": "Injected"}]},
        {"text": text, "expected": 3},
        {"text": text, "mapping": mapping, "expected": -1},
    ):
        r = empty_client.post("/api/import/commit", json={"expected": 3, **body})
        assert r.status_code == 422, (body, r.text)
    assert everything() == (0, 0, 0, 0)


@pytest.fixture
def lale(empty_client):
    """Lale, in a company of her own that has an organization called Kestrel Logistics."""
    with TestClient(empty_client.app) as c:
        c.headers["Authorization"] = f"Bearer {auth.local_token(auth.LALE)}"
        assert c.post("/api/company", json={"name": "Kaya Tekstil"}).status_code == 201
        assert c.post("/api/organizations", json={"name": "Kestrel Logistics"}).status_code == 201
        yield c


def test_rows_link_only_inside_the_importers_company(empty_client, lale):
    text = "Name,Organization,Stage,Value,Close date\nFleet,Kestrel Logistics,New,1,2027-01-01\n"
    mapping = preview(empty_client, text)["mapping"]
    # The deal names Lale's organization: in Ayşe's company it isn't found, so nothing is added.
    r = commit(empty_client, text, mapping, 1)
    assert (r.status_code, r.json()["error"]["code"]) == (409, "import_changed")
    assert commit(empty_client, text, mapping, 0).json()["error"]["code"] == "import_nothing"
    assert count(deals) == 0
    # Lale's own import links to her organization and lands in her company.
    result = accept(lale, text)
    assert result["counts"]["added"] == 1
    assert (count(organizations, company_id=1), count(deals, company_id=1)) == (0, 0)
    with db.engine().connect() as conn:
        deal = conn.execute(select(deals)).mappings().one()
        org = conn.execute(select(organizations)).mappings().one()
    assert deal["company_id"] == org["company_id"] != 1
    assert deal["organization_id"] == org["id"]


def test_a_failure_part_way_leaves_nothing_saved(empty_client, monkeypatch):
    real = save.insert_one
    calls = []

    def fail_on_the_third(conn, table, values):
        calls.append(values["name"])
        if len(calls) == 3:
            raise RuntimeError("The database went away")
        return real(conn, table, values)

    monkeypatch.setattr(save, "insert_one", fail_on_the_third)
    shown = preview(empty_client, sample("account.csv"))
    with pytest.raises(RuntimeError):
        commit(empty_client, sample("account.csv"), shown["mapping"], 3)
    assert len(calls) == 3
    assert count(organizations) == 0


# B-6: the limits and messages


def test_the_limits_hold_on_the_commit(empty_client):
    mapping = {"kind": "organizations", "columns": ["name"]}
    big = commit(empty_client, "Name\n" + "x" * (1024 * 1024), mapping, 1)
    assert (big.status_code, big.json()["error"]["code"]) == (413, "import_too_large")
    rows = "Name\n" + "".join(f"Org {n}\n" for n in range(1001))
    many = commit(empty_client, rows, mapping, 1001)
    assert (many.status_code, many.json()["error"]["code"]) == (422, "import_too_many_rows")
    assert everything() == (0, 0, 0, 0)


def test_a_file_of_1000_rows_is_imported(empty_client):
    rows = "Name\n" + "".join(f"Org {n}\n" for n in range(1000))
    result = accept(empty_client, rows, kind="organizations")
    assert result["counts"]["added"] == 1000
    assert count(organizations) == 1000


# B-7: the same file twice adds nothing the second time


def test_the_same_file_imported_twice_adds_nothing_the_second_time(empty_client):
    accept(empty_client, sample("account.csv"))
    before = everything()
    again = preview(empty_client, sample("account.csv"))
    assert again["counts"] == {"added": 0, "skipped": 3, "invalid": 0}
    r = commit(empty_client, sample("account.csv"), again["mapping"], 0)
    assert r.status_code == 422
    assert r.json()["error"] == {"code": "import_nothing", "message": routes.NOTHING, "fields": {}}
    assert everything() == before


def test_the_answer_counts_every_outcome(empty_client):
    empty_client.post("/api/organizations", json={"name": "Kestrel Logistics"})
    result = accept(empty_client, sample("account.csv"))
    assert result["counts"] == {"added": 2, "skipped": 1, "invalid": 0}
    assert [a["line"] for a in result["added"]] == [3, 4]
