"""The import's preview: what would happen to each row, checked with the areas' own rules, linked
by name and with duplicates skipped, in the importer's company only. Nothing is written."""

from contextlib import contextmanager
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

from ordo import auth, db
from ordo.crm.tables import organizations
from ordo.imports import rows

FIXTURES = Path(__file__).parent / "fixtures" / "import"


def sample(name: str) -> str:
    return (FIXTURES / name).read_bytes().decode("utf-8")


def preview(client, text: str, **body):
    r = client.post("/api/import/preview", json={"text": text, **body})
    assert r.status_code == 200, r.text
    return r.json()


def outcomes(answer) -> list[tuple[int, str]]:
    return [(row["line"], row["outcome"]) for row in answer["rows"]]


def add(client, path: str, **body) -> dict:
    r = client.post(f"/api/{path}", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def add_organizations(client, *names: str) -> dict[str, int]:
    return {name: add(client, "organizations", name=name)["id"] for name in names}


@pytest.fixture(autouse=True)
def no_model(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)


# Each kind


def test_a_data_loader_account_file_is_previewed_and_nothing_is_written(empty_client):
    answer = preview(empty_client, sample("account.csv"))
    assert answer["columns"][:3] == ["ID", "NAME", "WEBSITE"]
    assert answer["mapping"]["kind"] == "organizations"
    assert (answer["settled"], answer["model"], answer["hints"]) == (True, False, [])
    assert answer["counts"] == {"added": 3, "skipped": 0, "invalid": 0}
    first = answer["rows"][0]
    assert first == {
        "line": 2,
        "outcome": "added",
        "values": {
            "name": "Kestrel Logistics",
            "website": "https://kestrel.example",
            "industry": "Transport",
            "notes": "Fleet of 40 trucks, two depots",
        },
        "problem": None,
        "same_as": None,
        "note": None,
    }
    assert answer["rows"][2]["values"]["notes"] == "Buys yearly.\r\nPays on time."
    with db.engine().connect() as conn:
        assert conn.execute(organizations.select()).first() is None


def test_contacts_link_to_their_organization_by_name_in_any_capitals(empty_client):
    orgs = add_organizations(empty_client, "Kestrel Logistics", "Harbor & Pine")
    answer = preview(empty_client, sample("contact.csv"))
    assert outcomes(answer) == [(2, "added"), (3, "added"), (4, "invalid")]
    mira, tomas, ada = answer["rows"]
    assert mira["values"] == {
        "name": "Mira Okafor",
        "email": "mira@kestrel.example",
        "phone": "+1 555 0101",
        "job_title": "Fleet manager",
        "organization": "Kestrel Logistics",
        "organization_id": orgs["Kestrel Logistics"],
        "status": "lead",
    }
    # The mobile phone stands in for a blank phone; the name links whatever its capitals.
    assert tomas["values"]["phone"] == "+1 555 0102"
    assert tomas["values"]["organization_id"] == orgs["Harbor & Pine"]
    assert tomas["values"]["organization"] == "Harbor & Pine"
    assert ada["problem"] == {"field": "email", "message": "Enter a valid email address"}


def test_a_contact_whose_organization_isnt_in_ordo_is_added_without_one(empty_client):
    answer = preview(empty_client, "Name,Organization\nMira Okafor,Nowhere Ltd\n")
    row = answer["rows"][0]
    assert row["outcome"] == "added"
    assert row["values"]["organization_id"] is None
    assert row["note"] == rows.ADDED_WITHOUT_ORGANIZATION


def test_deals_link_by_name_and_need_their_organization(empty_client):
    add_organizations(empty_client, "Kestrel Logistics", "Harbor & Pine")
    answer = preview(empty_client, sample("opportunity.csv"))
    kestrel, harbor, mills = answer["rows"]
    assert kestrel["outcome"] == "added"
    assert kestrel["values"] | {"organization_id": None} == {
        "name": "Kestrel fleet tracking",
        "organization": "Kestrel Logistics",
        "organization_id": None,
        "stage": "proposal",
        "value": 2_400_000,
        "probability": 75,
        "close_date": "2027-02-15",
    }
    # A blank probability is the stage's usual one, as in the form.
    assert (harbor["values"]["stage"], harbor["values"]["probability"]) == ("won", 100)
    assert mills["outcome"] == "invalid"
    assert mills["problem"] == {"field": "organization", "message": rows.IMPORT_ORGANIZATIONS_FIRST}


def test_a_turkish_file_reads_its_amounts_dates_and_stages(empty_client):
    add_organizations(empty_client, "Kestrel Logistics", "Harbor & Pine")
    answer = preview(empty_client, sample("firsatlar-tr.csv"))
    assert answer["counts"] == {"added": 2, "skipped": 0, "invalid": 0}
    first, second = (r["values"] for r in answer["rows"])
    assert (first["value"], first["close_date"], first["stage"]) == (
        123_456,
        "2026-12-27",
        "proposal",
    )
    assert (first["probability"], second["value"], second["stage"]) == (60, 1_200_000, "won")


def test_products_from_a_pricebookentry_export(empty_client):
    answer = preview(empty_client, sample("pricebookentry.csv"))
    assert [r["values"] for r in answer["rows"]] == [
        {
            "name": "Route planner licence",
            "description": "Per vehicle, per year",
            "unit_price": 12_000,
        },
        {"name": "Installation day", "description": None, "unit_price": 95_000},
    ]


# The forms' messages


@pytest.mark.parametrize(
    ("text", "field", "message"),
    [
        ("Name,Website\n,a.example\n", "name", "Enter a name"),
        ("Name,Website\nA,not a site\n", "website", "Enter a valid web address, like example.com"),
        ("Name,Email\nA,nope\n", "email", "Enter a valid email address"),
        ("Name,Phone\nA,call me\n", "phone", "Use only digits, spaces and + - ( )"),
        ("Name,Unit price\nA,\n", "unit_price", "Enter a unit price"),
        ("Name,Unit price\nA,-4\n", "unit_price", "Enter an amount of $0 or more"),
        ("Name,Unit price\nA,1000000000000\n", "unit_price", "Enter an amount up to $100 billion"),
    ],
)
def test_a_bad_value_gets_the_forms_message(empty_client, text, field, message):
    row = preview(empty_client, text)["rows"][0]
    assert (row["outcome"], row["problem"]) == ("invalid", {"field": field, "message": message})


DEAL = "Name,Organization,Stage,Value,Probability,Close date\n"


@pytest.mark.parametrize(
    ("row", "field", "message"),
    [
        ("D,Kestrel,New,about 400,,2027-01-01", "value", "Enter an amount of $0 or more"),
        ("D,Kestrel,New,,,2027-01-01", "value", "Enter a value"),
        ("D,Kestrel,New,400,high,2027-01-01", "probability", "Enter a whole number from 0 to 100"),
        ("D,Kestrel,New,400,140,2027-01-01", "probability", "Enter a whole number from 0 to 100"),
        ("D,Kestrel,New,400,,next week", "close_date", "Choose a close date"),
        ("D,Kestrel,New,400,,2027-02-30", "close_date", "Choose a close date"),
        ("D,Kestrel,,400,,2027-01-01", "stage", "Choose a stage"),
        ("D,,New,400,,2027-01-01", "organization", "Choose an organization"),
    ],
)
def test_a_bad_deal_gets_the_forms_message(empty_client, row, field, message):
    add_organizations(empty_client, "Kestrel")
    answer = preview(empty_client, DEAL + row + "\n")
    assert answer["rows"][0]["problem"] == {"field": field, "message": message}


def test_a_row_with_more_values_than_columns_isnt_imported(empty_client):
    answer = preview(empty_client, "Name,Website\nA,a.example,extra\nB,b.example,\n")
    assert outcomes(answer) == [(2, "invalid"), (3, "added")]
    assert answer["rows"][0]["problem"] == {"field": None, "message": rows.TOO_MANY_VALUES}


# Stages and statuses


def test_a_stage_ordo_doesnt_know_is_open_until_it_is_mapped(empty_client):
    add_organizations(empty_client, "Kestrel Logistics", "Harbor & Pine", "Northwind Mills")
    answer = preview(empty_client, sample("opportunity.csv"))
    assert answer["open"] == {"stage": ["Discovery"]}
    assert answer["rows"][2]["problem"] == {"field": "stage", "message": "Choose a stage"}
    mapping = answer["mapping"] | {"values": {"stage": {"DISCOVERY": "qualified"}}}
    mapped = preview(empty_client, sample("opportunity.csv"), mapping=mapping)
    assert mapped["open"] == {}
    assert mapped["rows"][2]["values"]["stage"] == "qualified"
    assert mapped["rows"][2]["values"]["probability"] == 30


def test_a_contacts_status_is_lead_unless_the_file_says_otherwise(empty_client):
    answer = preview(empty_client, "Name,Status\nA,\nB,Müşteri\nC,Hot\n")
    assert [r["values"].get("status") for r in answer["rows"][:2]] == ["lead", "customer"]
    assert answer["open"] == {"status": ["Hot"]}
    assert answer["rows"][2]["problem"] == {"field": "status", "message": "Choose a status"}


# Duplicates


def test_an_organization_in_ordo_or_earlier_in_the_file_is_skipped(empty_client):
    add_organizations(empty_client, "Kestrel Logistics")
    text = "Name\nkestrel  LOGISTICS\nHarbor & Pine\nharbor & pine\n"
    answer = preview(empty_client, text, kind="organizations")
    assert outcomes(answer) == [(2, "skipped"), (3, "added"), (4, "skipped")]
    assert [r["same_as"] for r in answer["rows"]] == [None, None, 3]
    assert answer["counts"] == {"added": 1, "skipped": 2, "invalid": 0}


def test_a_product_is_a_duplicate_of_an_archived_one(empty_client):
    add(empty_client, "products", name="Old kit", unit_price_cents=100, archived=True)
    answer = preview(empty_client, "Name,Unit price\nOld Kit,1\n")
    assert outcomes(answer) == [(2, "skipped")]


def test_a_contact_is_a_duplicate_by_email_or_by_name_at_the_same_organization(empty_client):
    orgs = add_organizations(empty_client, "Kestrel", "Harbor")
    add(
        empty_client,
        "contacts",
        name="Mira",
        email="mira@k.example",
        organization_id=orgs["Kestrel"],
    )
    add(empty_client, "contacts", name="Tomas", organization_id=orgs["Kestrel"])
    text = (
        "Name,Email,Organization\n"
        "Someone else,MIRA@k.example,\n"  # the same email: skipped
        "Tomas,,kestrel\n"  # no email, the same name at the same organization: skipped
        "Tomas,,Harbor\n"  # at another organization: added
        "New,new@k.example,\n"
        "New again,new@k.example,\n"  # the same email earlier in the file
    )
    answer = preview(empty_client, text)
    assert outcomes(answer) == [(2, "skipped"), (3, "skipped"), (4, "added"), (5, "added")] + [
        (6, "skipped")
    ]
    assert answer["rows"][4]["same_as"] == 5


def test_a_contact_with_its_own_email_isnt_a_duplicate_of_a_namesake(empty_client):
    orgs = add_organizations(empty_client, "Kestrel")
    add(
        empty_client,
        "contacts",
        name="John Smith",
        email="john@a.example",
        organization_id=orgs["Kestrel"],
    )
    text = (
        "Name,Email,Organization\n"
        "John Smith,john.b@b.example,Kestrel\n"  # another email: another person
        "Jane Doe,jane@a.example,\n"
        "Jane Doe,jane@b.example,\n"  # a namesake earlier in the file, with another email
        "Jane Doe,,\n"  # no email: the earlier Jane Doe with no organization
    )
    answer = preview(empty_client, text)
    assert outcomes(answer) == [(2, "added"), (3, "added"), (4, "added"), (5, "skipped")]
    assert answer["rows"][3]["same_as"] == 3


def test_a_deal_is_a_duplicate_by_name_at_the_same_organization(empty_client):
    orgs = add_organizations(empty_client, "Kestrel", "Harbor")
    add(
        empty_client,
        "deals",
        name="Fleet",
        organization_id=orgs["Kestrel"],
        stage="new",
        value_cents=100,
        probability=10,
        close_date="2027-01-01",
    )
    rows_ = "Fleet,Kestrel,New,1,,2027-01-01\nFLEET,Harbor,New,1,,2027-01-01\nfleet,harbor,New,1,,2027-01-01\n"
    answer = preview(empty_client, DEAL + rows_)
    assert outcomes(answer) == [(2, "skipped"), (3, "added"), (4, "skipped")]


def test_an_invalid_row_isnt_a_duplicate_of_a_later_one(empty_client):
    answer = preview(empty_client, "Name,Website\nKestrel,not a site\nKestrel,k.example\n")
    assert outcomes(answer) == [(2, "invalid"), (3, "added")]


# Another company's records


@pytest.fixture
def lale(empty_client):
    """Lale, with a company of her own holding Kestrel Logistics, Mira's email, and Zed with no
    email and no organization."""
    with TestClient(empty_client.app) as c:
        c.headers["Authorization"] = f"Bearer {auth.local_token(auth.LALE)}"
        assert c.post("/api/company", json={"name": "Kaya Tekstil"}).status_code == 201
        org = add(c, "organizations", name="Kestrel Logistics")
        add(c, "contacts", name="Mira", email="mira@kestrel.example", organization_id=org["id"])
        add(c, "contacts", name="Zed")
        add(c, "products", name="Route planner licence", unit_price_cents=100)
        yield c


def test_another_companys_records_are_never_linked_or_duplicates(empty_client, lale):
    assert preview(empty_client, sample("account.csv"))["counts"]["added"] == 3
    assert preview(empty_client, sample("pricebookentry.csv"))["counts"]["added"] == 2
    contacts = preview(empty_client, sample("contact.csv"))
    mira = contacts["rows"][0]
    assert (mira["outcome"], mira["values"]["organization_id"]) == ("added", None)
    assert mira["note"] == rows.ADDED_WITHOUT_ORGANIZATION
    deals = preview(empty_client, sample("opportunity.csv"))
    assert deals["rows"][0]["problem"]["message"] == rows.IMPORT_ORGANIZATIONS_FIRST
    # Lale's Zed has no email and no organization, as Ayşe's row has: still not a duplicate.
    assert outcomes(preview(empty_client, "Name,Email\nZed,\n")) == [(2, "added")]


# The kind and the mapping


def test_unknown_headers_give_no_mapping_and_no_rows(empty_client):
    answer = preview(empty_client, sample("pasted.txt"))
    assert (answer["mapping"], answer["settled"], answer["rows"]) == (None, False, [])
    assert answer["counts"] == {"added": 0, "skipped": 0, "invalid": 0}
    assert answer["columns"] == ["Firma", "Yetkili", "Tel", "E-posta adresi"]


def test_a_chosen_kind_gets_the_fixed_rules_for_that_kind(empty_client):
    answer = preview(empty_client, "Name\nKestrel\n", kind="products")
    assert answer["mapping"]["kind"] == "products"
    assert answer["settled"] is False
    assert answer["rows"][0]["problem"] == {"field": "unit_price", "message": "Enter a unit price"}


def test_the_model_is_named_when_it_is_set_up(empty_client, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "a-key")
    monkeypatch.setenv("OPENROUTER_BASE_URL", "http://127.0.0.1:9")
    assert preview(empty_client, sample("pasted.txt"))["model"] is True


def test_each_column_comes_with_its_first_values(empty_client):
    text = "Name,Notes,Empty\nA,,\nB," + "x" * 80 + ",\nC,two,\nD,three,\nE,four,\n"
    answer = preview(empty_client, text, kind="organizations")
    assert answer["examples"] == [["A", "B", "C"], ["x" * 60, "two", "three"], []]


def test_the_hints_come_with_the_preview(empty_client):
    assert preview(empty_client, sample("product2.csv"))["hints"] != []


def test_the_preview_says_whether_the_fixed_rules_know_the_file(empty_client):
    """A known file is never offered to the model, even one the rules can't settle."""
    product2 = preview(empty_client, sample("product2.csv"))
    assert (product2["known"], product2["settled"]) == (True, False)
    assert preview(empty_client, sample("pasted.txt"))["known"] is False


MAPPING = {"kind": "contacts", "columns": ["name", "email"]}


@pytest.mark.parametrize(
    ("mapping", "field"),
    [
        ({**MAPPING, "columns": ["name", "value"]}, "mapping"),
        ({**MAPPING, "columns": ["name", "name"]}, "mapping"),
        ({**MAPPING, "columns": ["name"]}, "mapping"),
        ({**MAPPING, "columns": ["name", "email", None]}, "mapping"),
        ({**MAPPING, "values": {"stage": {"x": "new"}}}, "mapping"),
        ({**MAPPING, "values": {"status": {"x": "boss"}}}, "mapping"),
        ({**MAPPING, "values": {"status": {"x" * 201: "lead"}}}, "mapping"),
        ({**MAPPING, "rows": [{"name": "A"}]}, "mapping"),
        ({**MAPPING, "kind": "invoices"}, "mapping"),
        ({**MAPPING, "amounts": "roman"}, "mapping"),
    ],
)
def test_a_mapping_outside_the_rules_is_refused(empty_client, mapping, field):
    r = empty_client.post(
        "/api/import/preview", json={"text": "Name,Email\nA,a@b.example\n", "mapping": mapping}
    )
    assert r.status_code == 422, r.text
    assert field in r.json()["error"]["fields"]


def test_rows_sent_by_the_browser_are_refused(empty_client):
    r = empty_client.post(
        "/api/import/preview", json={"text": "Name\nA\n", "rows": [{"name": "B"}]}
    )
    assert r.status_code == 422
    assert "rows" in r.json()["error"]["fields"]


def test_the_limits_are_the_previews_too(empty_client):
    r = empty_client.post("/api/import/preview", json={"text": "Name\n" + "x" * (1024 * 1024)})
    assert (r.status_code, r.json()["error"]["code"]) == (413, "import_too_large")


def test_a_value_of_any_length_inside_the_size_limit_is_read(empty_client):
    long = preview(empty_client, "Name,Notes\nKestrel," + "x" * 200_000 + "\n")
    assert outcomes(long) == [(2, "added")]
    # A stray quote makes the rest of the text one value, which the preview shows.
    rest = "Harbor,b\n" * 20_000
    stray = preview(empty_client, 'Name,Notes\nKestrel,"a\n' + rest)
    assert outcomes(stray) == [(2, "added")]
    assert stray["rows"][0]["values"]["notes"] == ("a\n" + rest).strip()


def test_more_columns_than_a_mapping_can_hold_get_a_message(empty_client):
    text = ",".join(f"Column {n}" for n in range(501)) + "\n" + "x," * 500 + "x\n"
    for kind in (None, "organizations"):
        r = empty_client.post("/api/import/preview", json={"text": text, "kind": kind})
        assert (r.status_code, r.json()["error"]["code"]) == (422, "import_too_many_columns")


def test_the_preview_reads_on_one_read_transaction(empty_client, monkeypatch):
    """SQLite reads from one moment anyway; on Postgres only db.read() makes it so (test_db.py)."""
    add_organizations(empty_client, "Kestrel")
    reads = []
    original = db.read

    @contextmanager
    def watched():
        with original() as conn:
            reads.append(conn)
            yield conn

    monkeypatch.setattr(db, "read", watched)
    queries = []

    def record(conn, _cursor, statement, *_):
        if "FROM organizations" in statement or "FROM contacts" in statement:
            queries.append(conn)

    eng = db.engine()
    event.listen(eng, "before_cursor_execute", record)
    try:
        preview(empty_client, "Name,Email,Organization\nMira,m@k.example,Kestrel\n")
    finally:
        event.remove(eng, "before_cursor_execute", record)
    assert len(reads) == 1
    assert len(queries) == 3 and all(conn is reads[0] for conn in queries)
