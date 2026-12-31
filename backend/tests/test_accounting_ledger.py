from sqlalchemy import event

from conftest import TODAY
from ordo import db
from ordo.accounting import journal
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
LINE_KEYS = {
    "id",
    "line_id",
    "entry_date",
    "event",
    "reverses_id",
    "source",
    "debit_cents",
    "credit_cents",
    "balance_cents",
}


def ledger(client, account: str, **params) -> dict:
    r = client.get(f"/api/accounting/accounts/{account}/ledger", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def balances(client, on: str | None = None) -> dict[str, int]:
    r = client.get("/api/accounting/accounts", params={"on": on} if on else {})
    assert r.status_code == 200, r.text
    return {row["account"]: row["balance_cents"] for row in r.json()}


def add_bill(client, **changes) -> dict:
    r = client.post("/api/bills", json={**BILL, **changes})
    assert r.status_code == 201, r.text
    return r.json()


def paid_invoice(client, issue_date: str = TODAY) -> dict:
    org = client.post("/api/organizations", json={"name": "Acme Supply"}).json()["id"]
    line = {"description": "Steel shelving", "quantity": 2, "unit_price_cents": 18_900}
    body = {
        "organization_id": org,
        "issue_date": issue_date,
        "due_date": "2026-12-18",
        "lines": [line],
    }
    invoice = client.post("/api/invoices", json=body).json()
    for step in ("send", "pay"):
        r = client.post(f"/api/invoices/{invoice['id']}/{step}")
        assert r.status_code == 200, r.text
    return r.json()


def test_every_ledger_ends_at_its_accounts_balance(client):
    today = balances(client)
    for account in ACCOUNTS:
        page = ledger(client, account)
        assert page["account"] == account
        assert page["on"] == TODAY
        assert page["balance_cents"] == today[account], account
        if page["lines"]:
            assert page["lines"][0]["balance_cents"] == today[account], account
        else:
            assert today[account] == 0, account
    assert ledger(client, "payable")["lines"], "the sample data has bills"


def test_running_balances_are_cumulative_in_date_order(empty_client):
    invoice = paid_invoice(empty_client)
    total = invoice["total_cents"]
    page = ledger(empty_client, "receivable")
    assert page["total"] == 2
    payment, issue = page["lines"]
    assert set(payment) == LINE_KEYS
    assert (issue["event"], issue["debit_cents"], issue["credit_cents"]) == (
        "invoice_issued",
        total,
        0,
    )
    assert issue["balance_cents"] == total
    assert (payment["event"], payment["credit_cents"], payment["balance_cents"]) == (
        "invoice_paid",
        total,
        0,
    )
    assert payment["source"] == {
        "kind": "invoice",
        "id": invoice["id"],
        "label": f"INV-{invoice['number']:04d}",
        "exists": True,
    }
    assert page["balance_cents"] == 0


def test_lines_after_the_day_are_left_out(empty_client):
    invoice = paid_invoice(empty_client, issue_date="2026-11-10")
    page = ledger(empty_client, "receivable", on="2026-11-15")
    assert page["on"] == "2026-11-15"
    assert [line["event"] for line in page["lines"]] == ["invoice_issued"]
    assert page["balance_cents"] == invoice["total_cents"]
    assert page["balance_cents"] == balances(empty_client, "2026-11-15")["receivable"]


def test_the_months_are_twelve_month_ends_ending_at_on(empty_client):
    add_bill(empty_client, number="OLD", bill_date="2025-06-01", due_date="2025-07-01")
    add_bill(empty_client, bill_date="2026-03-15", due_date="2026-04-15")
    add_bill(empty_client, number="LATER", bill_date="2026-11-25", amount_cents=999)
    page = ledger(empty_client, "expense_rent")
    months = page["months"]
    assert [m["month"] for m in months] == [
        "2025-12",
        *(f"2026-{n:02d}" for n in range(1, 12)),
    ]
    assert [m["balance_cents"] for m in months] == [125_050] * 3 + [250_100] * 9
    assert months[-1]["balance_cents"] == page["balance_cents"]
    december = ledger(empty_client, "expense_rent", on="2026-12-31")["months"]
    assert december[0]["month"] == "2026-01"
    # November's end now counts the bill of the 25th, which `on` left out before.
    assert december[-2:] == [
        {"month": "2026-11", "balance_cents": 251_099},
        {"month": "2026-12", "balance_cents": 251_099},
    ]


def test_the_earliest_day_names_its_months_in_four_digits(empty_client):
    months = ledger(empty_client, "cash", on="1000-03-01")["months"]
    assert [m["month"] for m in months][:3] == ["0999-04", "0999-05", "0999-06"]
    assert months[-1]["month"] == "1000-03"
    assert {m["balance_cents"] for m in months} == {0}


def test_a_second_page_keeps_the_running_balance(client):
    first = ledger(client, "payable", limit=5)
    second = ledger(client, "payable", limit=5, offset=5)
    assert first["total"] == second["total"] > 10
    assert len(first["lines"]) == len(second["lines"]) == 5
    last = first["lines"][-1]
    assert second["lines"][0]["balance_cents"] == (
        last["balance_cents"] - last["debit_cents"] + last["credit_cents"]
    )
    assert second["balance_cents"] == first["balance_cents"]
    everything = ledger(client, "payable", limit=100)["lines"]
    assert everything[5:10] == second["lines"]
    assert ledger(client, "payable", offset=100)["lines"] == []


def cursor(line: dict) -> dict:
    """The parameters that ask for the lines after this one."""
    return {
        "before_date": line["entry_date"],
        "before_id": line["id"],
        "before_line": line["line_id"],
    }


def test_every_line_has_its_own_line_id(client):
    lines = ledger(client, "payable", limit=100)["lines"]
    ids = [line["line_id"] for line in lines]
    assert len(set(ids)) == len(ids)


def test_a_page_after_a_cursor_carries_the_real_running_balance(client):
    first = ledger(client, "payable", limit=5)
    page = ledger(client, "payable", limit=5, **cursor(first["lines"][-1]))
    # The same five lines, with the same balances, as the offset says: the sum runs over every
    # line up to the day, not over the lines the cursor leaves.
    assert page["lines"] == ledger(client, "payable", limit=5, offset=5)["lines"]
    assert page["total"] == first["total"]


def test_a_page_after_a_cursor_follows_the_last_line_whatever_was_added(client):
    every = ledger(client, "payable", limit=100)["lines"]
    first = ledger(client, "payable", limit=5)["lines"]
    add_bill(client, bill_date=TODAY, number="ASM-2002")  # the newest line, inside what is loaded
    page = ledger(client, "payable", limit=5, **cursor(first[-1]))
    assert [(line["id"], line["line_id"]) for line in page["lines"]] == [
        (line["id"], line["line_id"]) for line in every[5:10]
    ]
    assert page["total"] == len(every) + 1


def test_a_cursor_splits_two_lines_of_one_entry_on_one_account(client):
    with db.write() as conn:
        entry_id = journal.post(
            conn,
            entry_date=TODAY,
            event="bill_added",
            source=journal.Source("bill", 990, "Split Supplies X-1", 1),
            lines=[("payable", 100, 0), ("payable", 50, 0), ("cash", 0, 150)],
            user_id=None,
        )
    assert entry_id is not None
    newest = ledger(client, "payable", limit=1)["lines"][0]
    next_one = ledger(client, "payable", limit=1, **cursor(newest))["lines"][0]
    assert newest["id"] == next_one["id"] == entry_id
    assert next_one["line_id"] < newest["line_id"]
    after = ledger(client, "payable", limit=1, **cursor(next_one))["lines"][0]
    assert after["id"] != entry_id


def test_a_cursor_needs_all_three_of_its_fields(client):
    def fields(**params) -> dict:
        r = client.get("/api/accounting/accounts/cash/ledger", params=params)
        assert r.status_code == 422, r.text
        return r.json()["error"]["fields"]

    invalid = "This value isn't valid"
    assert fields(before_date="2026-05-01") == {"before_id": invalid, "before_line": invalid}
    assert fields(before_id=3, before_line=4) == {"before_date": invalid}
    assert fields(before_date="x", before_id=3, before_line=4) == {"before_date": "Choose a date"}


def count_selects(client, account: str) -> int:
    count = 0

    def record(_conn, _cursor, statement, *_):
        nonlocal count
        if statement.lstrip().upper().startswith("SELECT"):
            count += 1

    eng = db.engine()
    event.listen(eng, "before_cursor_execute", record)
    try:
        ledger(client, account)
    finally:
        event.remove(eng, "before_cursor_execute", record)
    return count


def test_the_queries_dont_grow_with_the_lines(client):
    ledger(client, "payable")  # the first request signs in; the counts below are the route's alone
    few = count_selects(client, "payable")
    with db.write() as conn:
        for n in range(60):
            journal.post(
                conn,
                entry_date="2026-08-01",
                event="bill_added",
                source=journal.Source("bill", 900 + n, f"Extra Supplies X-{n}", 1),
                lines=[("expense_other", 100, 0), ("payable", 0, 100)],
                user_id=None,
            )
    assert ledger(client, "payable")["total"] > 60
    assert count_selects(client, "payable") == few


def test_a_bad_day_or_page_is_refused(client):
    def fields(**params) -> dict:
        r = client.get("/api/accounting/accounts/cash/ledger", params=params)
        assert r.status_code == 422, r.text
        return r.json()["error"]["fields"]

    assert fields(on="2026-02-30") == {"on": "Choose a date"}
    # The books start in the year 1000, as Profit and loss's earliest period does.
    assert fields(on="0999-05-01") == {"on": "Choose a date"}
    assert fields(on="0999-12-31") == {"on": "Choose a date"}
    assert fields(limit=0) == {"limit": "This value isn't valid"}
    assert fields(limit=101) == {"limit": "This value isn't valid"}
    assert fields(offset=-1) == {"offset": "This value isn't valid"}


def test_an_unknown_account_is_a_404(client):
    r = client.get("/api/accounting/accounts/petty_cash/ledger")
    assert r.status_code == 404, r.text
    assert r.json()["error"]["code"] == "not_found"
    assert r.json()["error"]["message"] == "This account doesn't exist."


def test_signed_out_the_ledger_refuses(anon_client):
    r = anon_client.get("/api/accounting/accounts/cash/ledger")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


def test_a_cursor_number_too_large_for_the_database_is_refused_not_a_500(client):
    huge = 99_999_999_999_999_999_999
    for params in (
        {"before_date": "2026-05-01", "before_id": huge, "before_line": 1},
        {"before_date": "2026-05-01", "before_id": 1, "before_line": huge},
    ):
        r = client.get("/api/accounting/accounts/cash/ledger", params=params)
        assert r.status_code == 422, (params, r.status_code, r.text[:200])
