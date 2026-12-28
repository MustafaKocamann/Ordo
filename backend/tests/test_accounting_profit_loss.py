"""The profit and loss endpoint: each month's revenue and expenses, read from the books."""

from conftest import TODAY
from ordo.billing.bills import CATEGORIES

BILL = {
    "number": "ASM-1001",
    "supplier": "Allied Steel Mills",
    "category": "rent",
    "amount_cents": 125_050,
    "bill_date": "2026-03-10",
    "due_date": "2026-04-10",
    "notes": None,
}
PATH = "/api/accounting/profit-and-loss"


def add_bill(client, **changes) -> dict:
    r = client.post("/api/bills", json={**BILL, **changes})
    assert r.status_code == 201, r.text
    return r.json()


def sent_invoice(client, issue_date: str, cents: int = 37_800, due_date: str = TODAY) -> dict:
    org = client.post("/api/organizations", json={"name": "Acme Supply"}).json()["id"]
    line = {"description": "Steel shelving", "quantity": 1, "unit_price_cents": cents}
    body = {"organization_id": org, "issue_date": issue_date, "due_date": due_date, "lines": [line]}
    invoice = client.post("/api/invoices", json=body).json()
    assert client.post(f"/api/invoices/{invoice['id']}/send").status_code == 200
    return invoice


def months(client, start: str, end: str) -> list[dict]:
    r = client.get(PATH, params={"from": start, "to": end})
    assert r.status_code == 200, r.text
    return r.json()


def expenses(**cents: int) -> dict[str, int]:
    return {category: cents.get(category, 0) for category in CATEGORIES}


def test_each_month_has_its_revenue_and_every_category_s_expenses(empty_client):
    sent_invoice(empty_client, "2026-03-31")
    add_bill(empty_client, bill_date="2026-03-01")
    add_bill(empty_client, number="RL-1", category="shipping", amount_cents=9_900)
    assert months(empty_client, "2026-02", "2026-04") == [
        {"month": "2026-02", "revenue_cents": 0, "expenses": expenses()},
        {
            "month": "2026-03",
            "revenue_cents": 37_800,
            "expenses": expenses(rent=125_050, shipping=9_900),
        },
        {"month": "2026-04", "revenue_cents": 0, "expenses": expenses()},
    ]
    assert list(months(empty_client, "2026-03", "2026-03")[0]["expenses"]) == CATEGORIES


def test_a_payment_changes_nothing(empty_client):
    invoice = sent_invoice(empty_client, "2026-03-05")
    bill = add_bill(empty_client)
    before = months(empty_client, "2026-03", TODAY[:7])
    assert empty_client.post(f"/api/invoices/{invoice['id']}/pay").status_code == 200
    assert empty_client.post(f"/api/bills/{bill['id']}/pay").status_code == 200
    assert months(empty_client, "2026-03", TODAY[:7]) == before


def test_a_deleted_invoice_nets_its_month_back_to_zero(empty_client):
    invoice = sent_invoice(empty_client, "2026-03-05")
    assert empty_client.delete(f"/api/invoices/{invoice['id']}").status_code == 204
    assert months(empty_client, "2026-03", "2026-03")[0]["revenue_cents"] == 0


def test_a_changed_bill_moves_its_amount_to_the_new_category_in_its_month(empty_client):
    bill = add_bill(empty_client)
    body = {**BILL, "category": "utilities", "amount_cents": 50_000}
    assert empty_client.put(f"/api/bills/{bill['id']}", json=body).status_code == 200
    assert months(empty_client, "2026-03", "2026-03")[0]["expenses"] == expenses(utilities=50_000)


def test_a_bill_on_a_month_s_last_day_counts_in_that_month(empty_client):
    add_bill(empty_client, bill_date="2026-02-28", due_date="2026-03-28")
    feb, mar = months(empty_client, "2026-02", "2026-03")
    assert (feb["expenses"]["rent"], mar["expenses"]["rent"]) == (125_050, 0)


def test_an_entry_dated_after_today_counts_in_its_month_so_far(empty_client):
    """The month in progress holds its whole month, as the Journal's link on its dates does."""
    later = f"{TODAY[:7]}-30"
    add_bill(empty_client, bill_date=later, due_date=later)
    sent_invoice(empty_client, later, due_date=later)
    month = months(empty_client, TODAY[:7], TODAY[:7])[0]
    assert (month["revenue_cents"], month["expenses"]["rent"]) == (37_800, 125_050)


def test_the_totals_equal_the_accounts_balances(client):
    """The sample company's books: every month up to today adds up to each account's balance."""
    rows = months(client, "2016-12", TODAY[:7])
    balances = {
        a["account"]: a["balance_cents"] for a in client.get("/api/accounting/accounts").json()
    }
    assert sum(m["revenue_cents"] for m in rows) == -balances["revenue"]
    for category in CATEGORIES:
        spent = sum(m["expenses"][category] for m in rows)
        assert spent == balances[f"expense_{category}"], category


def test_a_bad_range_is_refused_as_the_months_route_refuses_it(empty_client):
    def field(**params) -> dict:
        r = empty_client.get(PATH, params=params)
        assert r.status_code == 422, r.text
        return r.json()["error"]["fields"]

    assert field(**{"from": "2026-13", "to": "2026-12"}) == {"from": "Choose a month"}
    assert field(**{"from": "2026-05", "to": "2026-04"}) == {
        "to": "Choose a month on or after the start month"
    }
    assert field(**{"from": "2016-01", "to": "2026-01"}) == {"to": "Choose at most 120 months"}
    assert field(**{"from": "2016-01"}) == {"to": "This value isn't valid"}


def test_signed_out_it_refuses(anon_client):
    r = anon_client.get(PATH, params={"from": "2026-01", "to": "2026-02"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"
