from ordo.accounting.journal import ACCOUNTS

BILL = {
    "number": "ASM-1001",
    "supplier": "Allied Steel Mills",
    "category": "rent",
    "amount_cents": 125_050,
    "bill_date": "2026-11-10",
    "due_date": "2026-12-10",
    "notes": None,
}
UNKNOWN_ACCOUNT = "This account doesn't exist."


def add_bill(client, **changes) -> dict:
    r = client.post("/api/bills", json={**BILL, **changes})
    assert r.status_code == 201, r.text
    return r.json()


def balances(client, on: str | None = None) -> dict[str, int]:
    r = client.get("/api/accounting/accounts", params={"on": on} if on else {})
    assert r.status_code == 200, r.text
    return {row["account"]: row["balance_cents"] for row in r.json()}


def test_every_account_is_listed_in_order_with_its_balance(empty_client):
    add_bill(empty_client)
    rows = empty_client.get("/api/accounting/accounts").json()
    assert [row["account"] for row in rows] == list(ACCOUNTS)
    assert all(set(row) == {"account", "balance_cents"} for row in rows)
    by_account = {row["account"]: row["balance_cents"] for row in rows}
    assert by_account["expense_rent"] == 125_050
    assert by_account["payable"] == -125_050
    assert by_account["cash"] == 0


def test_a_balance_counts_entries_on_or_before_the_day(empty_client):
    add_bill(empty_client, bill_date="2026-11-10")
    add_bill(empty_client, number="ASM-1002", bill_date="2026-11-12", amount_cents=1_000)
    assert balances(empty_client, "2026-11-09")["expense_rent"] == 0
    assert balances(empty_client, "2026-11-10")["expense_rent"] == 125_050
    assert balances(empty_client, "2026-11-11")["expense_rent"] == 125_050
    assert balances(empty_client, "2026-11-12")["expense_rent"] == 126_050
    assert balances(empty_client)["expense_rent"] == 126_050


def test_months_include_the_empty_ones(empty_client):
    add_bill(empty_client, bill_date="2026-03-15", due_date="2026-04-15")
    r = empty_client.get(
        "/api/accounting/accounts/expense_rent/months", params={"from": "2025-12", "to": "2026-04"}
    )
    assert r.status_code == 200, r.text
    assert r.json() == [
        {"month": "2025-12", "debit_cents": 0, "credit_cents": 0},
        {"month": "2026-01", "debit_cents": 0, "credit_cents": 0},
        {"month": "2026-02", "debit_cents": 0, "credit_cents": 0},
        {"month": "2026-03", "debit_cents": 125_050, "credit_cents": 0},
        {"month": "2026-04", "debit_cents": 0, "credit_cents": 0},
    ]


def test_more_than_120_months_is_refused(empty_client):
    path = "/api/accounting/accounts/cash/months"
    ok = empty_client.get(path, params={"from": "2016-01", "to": "2025-12"})
    assert ok.status_code == 200 and len(ok.json()) == 120
    r = empty_client.get(path, params={"from": "2016-01", "to": "2026-01"})
    assert r.status_code == 422
    assert r.json()["error"]["fields"] == {"to": "Choose at most 120 months"}


def test_an_unknown_account_is_a_404(empty_client):
    for path, params in (
        ("/api/accounting/accounts/petty_cash/months", {"from": "2026-01", "to": "2026-02"}),
        (
            "/api/accounting/entries",
            {"account": "petty_cash", "from": "2026-01-01", "to": "2026-12-31"},
        ),
    ):
        r = empty_client.get(path, params=params)
        assert r.status_code == 404, r.text
        assert r.json()["error"]["code"] == "not_found"
        assert r.json()["error"]["message"] == UNKNOWN_ACCOUNT


def test_a_bad_date_is_a_422(empty_client):
    def fields(path: str, **params) -> dict:
        r = empty_client.get(path, params=params)
        assert r.status_code == 422, r.text
        return r.json()["error"]["fields"]

    assert fields("/api/accounting/accounts", on="2026-02-30") == {"on": "Choose a date"}
    months = "/api/accounting/accounts/cash/months"
    assert fields(months, **{"from": "2026-13", "to": "2026-12"}) == {"from": "Choose a month"}
    assert fields(months, **{"from": "2026-05", "to": ""}) == {"to": "Choose a month"}
    assert fields(months, **{"from": "2026-05"}) == {"to": "This value isn't valid"}
    assert fields(months, **{"from": "2026-05", "to": "2026-04"}) == {
        "to": "Choose a month on or after the start month"
    }
    entries = "/api/accounting/entries"
    assert fields(entries, account="cash", **{"from": "yesterday", "to": "2026-12-31"}) == {
        "from": "Choose a date"
    }
    assert fields(entries, account="cash", **{"from": "2026-05-02", "to": "2026-05-01"}) == {
        "to": "Choose a date on or after the start date"
    }
    assert "account" in fields(entries, **{"from": "2026-05-01", "to": "2026-05-02"})


def test_entries_are_newest_first_with_every_line_of_each_entry(empty_client):
    first = add_bill(empty_client, bill_date="2026-11-10")
    second = add_bill(empty_client, number="ASM-1002", bill_date="2026-11-12", category="other")
    third = add_bill(empty_client, number="ASM-1003", bill_date="2026-11-12")
    r = empty_client.get(
        "/api/accounting/entries",
        params={"account": "payable", "from": "2026-11-10", "to": "2026-11-12"},
    )
    assert r.status_code == 200, r.text
    rows = r.json()
    assert [row["source"]["id"] for row in rows] == [third["id"], second["id"], first["id"]]
    top = rows[0]
    assert set(top) == {
        "id",
        "entry_date",
        "event",
        "reverses_id",
        "created_at",
        "created_by",
        "lines",
        "source",
    }
    assert (top["entry_date"], top["event"], top["reverses_id"]) == (
        "2026-11-12",
        "bill_added",
        None,
    )
    assert top["lines"] == [
        {"account": "expense_rent", "debit_cents": 125_050, "credit_cents": 0},
        {"account": "payable", "debit_cents": 0, "credit_cents": 125_050},
    ]
    only_one_day = empty_client.get(
        "/api/accounting/entries",
        params={"account": "expense_other", "from": "2026-11-12", "to": "2026-11-12"},
    ).json()
    assert [row["source"]["id"] for row in only_one_day] == [second["id"]]


def test_entries_link_to_their_source_and_say_when_it_is_gone(empty_client):
    bill = add_bill(empty_client)
    params = {"account": "expense_rent", "from": "2026-11-01", "to": "2026-11-30"}
    [entry] = empty_client.get("/api/accounting/entries", params=params).json()
    assert entry["source"] == {
        "kind": "bill",
        "id": bill["id"],
        "label": "Allied Steel Mills ASM-1001",
        "exists": True,
    }
    assert empty_client.delete(f"/api/bills/{bill['id']}").status_code == 204
    rows = empty_client.get("/api/accounting/entries", params=params).json()
    assert [row["event"] for row in rows] == ["bill_added_reversed", "bill_added"]
    for row in rows:
        assert row["source"] == {
            "kind": "bill",
            "id": bill["id"],
            "label": "Allied Steel Mills ASM-1001",
            "exists": False,
        }
    assert rows[0]["reverses_id"] == rows[1]["id"]


def test_an_invoice_source_exists_by_its_own_table(client):
    paid = next(i for i in client.get("/api/invoices").json() if i["status"] == "paid")
    rows = client.get(
        "/api/accounting/entries",
        params={"account": "cash", "from": "2000-01-01", "to": "2099-12-31"},
    ).json()
    mine = [r for r in rows if r["source"]["id"] == paid["id"] and r["source"]["kind"] == "invoice"]
    assert mine and all(r["source"]["exists"] for r in mine)
    assert mine[0]["source"]["label"] == f"INV-{paid['number']:04d}"


def test_signed_out_every_accounting_route_refuses(anon_client):
    for path in (
        "/api/accounting/accounts",
        "/api/accounting/accounts/cash/months?from=2026-01&to=2026-02",
        "/api/accounting/entries?account=cash&from=2026-01-01&to=2026-02-01",
    ):
        r = anon_client.get(path)
        assert r.status_code == 401, path
        assert r.json()["error"]["code"] == "unauthorized"


def test_cash_today_equals_paid_invoices_minus_paid_bills(client):
    today = "2026-11-18"
    invoices = client.get("/api/invoices").json()
    bills = client.get("/api/bills").json()
    received = sum(i["total_cents"] for i in invoices if i["paid_on"] and i["paid_on"] <= today)
    spent = sum(b["amount_cents"] for b in bills if b["paid_on"] and b["paid_on"] <= today)
    assert received > 0 and spent > 0
    assert balances(client)["cash"] == received - spent
