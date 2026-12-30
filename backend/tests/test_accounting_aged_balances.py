"""The aged balances endpoint: what each customer and supplier owes at the end of a day, by bucket."""

from datetime import date, timedelta

from sqlalchemy import event
from test_accounting_balance_sheet import DAYS

from conftest import TODAY
from ordo import db

PATH = "/api/accounting/aged-balances"
BUCKETS = ["not_due", "days_1_30", "days_31_60", "days_61_90", "days_over_90"]
ON = date.fromisoformat(TODAY)


def aged(client, **params) -> dict:
    r = client.get(PATH, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def due(days_overdue: int) -> str:
    """The due date of a document this many days past due on the tests' date."""
    return (ON - timedelta(days=days_overdue)).isoformat()


def organization(client, name: str = "Acme Supply") -> int:
    r = client.post("/api/organizations", json={"name": name})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def invoice(client, org: int, due_date: str, cents: int = 10_000, issue_date: str = "2026-07-01"):
    line = {"description": "Steel shelving", "quantity": 1, "unit_price_cents": cents}
    body = {"organization_id": org, "issue_date": issue_date, "due_date": due_date, "lines": [line]}
    r = client.post("/api/invoices", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def sent(client, org: int, due_date: str, cents: int = 10_000, issue_date: str = "2026-07-01"):
    doc = invoice(client, org, due_date, cents, issue_date)
    assert client.post(f"/api/invoices/{doc['id']}/send").status_code == 200
    return doc


def bill(client, number: str, due_date: str, cents: int = 10_000, **changes) -> dict:
    body = {
        "number": number,
        "supplier": "Allied Steel Mills",
        "category": "raw_materials",
        "amount_cents": cents,
        "bill_date": "2026-07-01",
        "due_date": due_date,
        "notes": None,
        **changes,
    }
    r = client.post("/api/bills", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def where(view: dict) -> dict[str, str]:
    """Each document's label and its bucket."""
    return {d["label"]: d["bucket"] for r in view["rows"] for d in r["documents"]}


def test_every_document_falls_in_its_bucket_the_boundary_days_included(empty_client):
    org = organization(empty_client)
    days = {-1: "not_due", 0: "not_due", 1: "days_1_30", 30: "days_1_30", 31: "days_31_60"}
    days |= {60: "days_31_60", 61: "days_61_90", 90: "days_61_90", 91: "days_over_90"}
    labels = {}
    for overdue in days:
        labels[f"INV-{sent(empty_client, org, due(overdue))['number']:04d}"] = overdue
        bill(empty_client, f"B-{overdue}", due(overdue))
    body = aged(empty_client)
    assert body["on"] == TODAY
    assert where(body["receivable"]) == {label: days[n] for label, n in labels.items()}
    assert where(body["payable"]) == {f"B-{n}": b for n, b in days.items()}
    docs = body["payable"]["rows"][0]["documents"]
    assert {d["label"]: d["days_overdue"] for d in docs} == {f"B-{n}": n for n in days}


def test_a_row_adds_up_and_the_totals_add_up_the_rows(empty_client):
    a, b = organization(empty_client, "Alder & Finch"), organization(empty_client, "Brightline")
    sent(empty_client, a, due(5), 12_345)
    sent(empty_client, a, due(45), 50_000)
    sent(empty_client, b, due(-3), 7_000)
    sent(empty_client, b, due(120), 1_000)
    view = aged(empty_client)["receivable"]
    for row in view["rows"]:
        assert sum(row["buckets"].values()) == row["total_cents"]
        assert sum(d["amount_cents"] for d in row["documents"]) == row["total_cents"]
        for key in BUCKETS:
            assert row["buckets"][key] == sum(
                d["amount_cents"] for d in row["documents"] if d["bucket"] == key
            )
    assert view["totals"] == {
        "buckets": {
            "not_due": 7_000,
            "days_1_30": 12_345,
            "days_31_60": 50_000,
            "days_61_90": 0,
            "days_over_90": 1_000,
        },
        "total_cents": 70_345,
    }


def test_oldest_unpaid_debt_first_then_the_larger_amount_then_the_name(empty_client):
    orgs = {name: organization(empty_client, name) for name in ("Corbel", "alder", "Brightline")}
    sent(empty_client, orgs["Corbel"], due(10), 5_000)
    sent(empty_client, orgs["alder"], due(40), 1_000)
    sent(empty_client, orgs["Brightline"], due(40), 1_000)
    sent(empty_client, orgs["Corbel"], due(-5), 90_000)
    rows = aged(empty_client)["receivable"]["rows"]
    assert [r["name"] for r in rows] == ["alder", "Brightline", "Corbel"]
    sent(empty_client, orgs["Brightline"], due(1), 1)
    rows = aged(empty_client)["receivable"]["rows"]
    assert [r["name"] for r in rows] == ["Brightline", "alder", "Corbel"]
    # A row's documents come oldest due date first.
    assert [d["days_overdue"] for d in rows[2]["documents"]] == [10, -5]
    assert rows[0]["key"] == str(orgs["Brightline"])
    assert rows[0]["organization_id"] == orgs["Brightline"]


def test_a_paid_invoice_is_owed_until_the_day_it_was_paid(empty_client):
    doc = sent(empty_client, organization(empty_client), "2026-10-31", issue_date="2026-10-01")
    assert empty_client.post(f"/api/invoices/{doc['id']}/pay").status_code == 200
    assert aged(empty_client)["receivable"]["rows"] == []
    yesterday = aged(empty_client, on="2026-11-17")["receivable"]
    assert where(yesterday) == {"INV-0001": "days_1_30"}
    assert yesterday["rows"][0]["documents"][0]["days_overdue"] == 17
    # Before its issue date it wasn't owed yet.
    assert aged(empty_client, on="2026-09-30")["receivable"]["rows"] == []


def test_a_paid_bill_is_owed_until_the_day_it_was_paid(empty_client):
    doc = bill(empty_client, "ASM-1", "2026-09-01")
    assert empty_client.post(f"/api/bills/{doc['id']}/pay").status_code == 200
    assert aged(empty_client)["payable"]["rows"] == []
    assert where(aged(empty_client, on="2026-11-17")["payable"]) == {"ASM-1": "days_61_90"}


def test_a_document_paid_before_its_own_date_is_paid_ahead_below_zero(empty_client):
    # Issued and billed for the 25th, both paid on the tests' date, the 18th: the books hold the
    # payments and not yet the documents, so Receivable and Payable are on the wrong side.
    org = organization(empty_client)
    doc = sent(empty_client, org, "2026-12-25", 7_500, issue_date="2026-11-25")
    assert empty_client.post(f"/api/invoices/{doc['id']}/pay").status_code == 200
    sent(empty_client, org, due(10), 20_000)
    ahead = bill(empty_client, "ASM-3", "2026-12-25", 4_000, bill_date="2026-11-25")
    assert empty_client.post(f"/api/bills/{ahead['id']}/pay").status_code == 200
    balances = {
        a["account"]: a["balance_cents"]
        for a in empty_client.get("/api/accounting/accounts", params={"on": TODAY}).json()
    }
    body = aged(empty_client)
    assert body["receivable"]["totals"]["total_cents"] == balances["receivable"] == 12_500
    assert body["payable"]["totals"]["total_cents"] == -balances["payable"] == -4_000
    (row,) = body["receivable"]["rows"]
    assert row["buckets"] == {**dict.fromkeys(BUCKETS, 0), "not_due": -7_500, "days_1_30": 20_000}
    assert [(d["label"], d["amount_cents"]) for d in row["documents"]] == [
        ("INV-0002", 20_000),
        ("INV-0001", -7_500),
    ]
    assert where(body["payable"]) == {"ASM-3": "not_due"}
    # The day before, neither the payment nor the document was in the books.
    assert aged(empty_client, on="2026-11-17")["receivable"]["totals"]["total_cents"] == 20_000


def test_a_draft_and_a_deleted_invoice_are_never_owed(empty_client):
    org = organization(empty_client)
    invoice(empty_client, org, due(40))
    gone = sent(empty_client, org, due(40))
    assert empty_client.delete(f"/api/invoices/{gone['id']}").status_code == 204
    gone_bill = bill(empty_client, "ASM-9", due(40))
    assert empty_client.delete(f"/api/bills/{gone_bill['id']}").status_code == 204
    body = aged(empty_client, on="2026-11-01")
    assert body["receivable"] == {
        "rows": [],
        "totals": {"buckets": dict.fromkeys(BUCKETS, 0), "total_cents": 0},
    }
    assert body["payable"]["rows"] == []


def test_an_invoice_whose_organization_was_deleted_is_still_owed(empty_client):
    org = organization(empty_client)
    sent(empty_client, org, due(3), 4_200)
    assert empty_client.delete(f"/api/organizations/{org}").status_code == 204
    rows = aged(empty_client)["receivable"]["rows"]
    assert [(r["key"], r["name"], r["organization_id"], r["total_cents"]) for r in rows] == [
        ("none", None, None, 4_200)
    ]


def test_one_supplier_however_its_bills_spell_it(empty_client):
    # The newest bill goes in first, so neither the last row read nor the highest id names it.
    bill(empty_client, "A-2", due(50), supplier="allied  STEEL mills ", bill_date="2026-07-02")
    bill(empty_client, "A-1", due(5), bill_date="2026-07-01")
    rows = aged(empty_client)["payable"]["rows"]
    assert len(rows) == 1
    assert (rows[0]["key"], rows[0]["organization_id"]) == ("allied steel mills", None)
    # Named as its newest bill spells it.
    assert rows[0]["name"] == "allied  STEEL mills"
    assert rows[0]["total_cents"] == 20_000


def test_a_bill_s_new_due_date_moves_it_to_another_bucket(empty_client):
    doc = bill(empty_client, "ASM-2", due(10))
    body = {k: doc[k] for k in ("number", "supplier", "category", "amount_cents", "bill_date")}
    r = empty_client.put(
        f"/api/bills/{doc['id']}", json={**body, "due_date": due(70), "notes": None}
    )
    assert r.status_code == 200, r.text
    assert where(aged(empty_client)["payable"]) == {"ASM-2": "days_61_90"}


def test_on_the_sample_data_the_totals_are_receivable_and_payable_on_every_day(client):
    for day in DAYS:
        balances = {
            a["account"]: a["balance_cents"]
            for a in client.get("/api/accounting/accounts", params={"on": day}).json()
        }
        body = aged(client, on=day)
        assert body["receivable"]["totals"]["total_cents"] == balances["receivable"], day
        assert body["payable"]["totals"]["total_cents"] == -balances["payable"], day


def test_on_the_sample_data_every_bucket_has_a_customer_and_a_supplier(client):
    body = aged(client)
    for view in ("receivable", "payable"):
        for key in BUCKETS:
            assert any(r["buckets"][key] > 0 for r in body[view]["rows"]), (view, key)


def count_selects(client) -> int:
    count = 0

    def record(_conn, _cursor, statement, *_):
        nonlocal count
        if statement.lstrip().upper().startswith("SELECT"):
            count += 1

    eng = db.engine()
    event.listen(eng, "before_cursor_execute", record)
    try:
        aged(client)
    finally:
        event.remove(eng, "before_cursor_execute", record)
    return count


def test_the_queries_dont_grow_with_the_documents(empty_client):
    count_selects(empty_client)  # the first request also reads the account and its company
    none = count_selects(empty_client)
    org = organization(empty_client)
    for n in range(12):
        sent(empty_client, org, due(n * 10))
        bill(empty_client, f"Q-{n}", due(n * 10))
    assert count_selects(empty_client) == none


def test_a_bad_day_is_refused(empty_client):
    for on in ("2026-13-01", "soon", "0999-12-31"):
        r = empty_client.get(PATH, params={"on": on})
        assert r.status_code == 422, on
        assert r.json()["error"]["fields"] == {"on": "Choose a date"}, on


def test_signed_out_it_refuses(anon_client):
    assert anon_client.get(PATH).status_code == 401
