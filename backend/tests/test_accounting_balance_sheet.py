"""The balance sheet endpoint: the books' position at the end of each of 12 days."""

import calendar
import re
from pathlib import Path

from test_accounting_profit_loss import add_bill, sent_invoice

from conftest import TODAY

SAMPLE_DATA = Path(__file__).resolve().parents[2] / "docs" / "specs" / "sample-data.md"

PATH = "/api/accounting/balance-sheet"
FIGURES = (
    "cash_cents",
    "receivable_cents",
    "payable_cents",
    "tax_payable_cents",
    "owners_equity_cents",
    "profit_cents",
)
# The tests' today is 18 Nov 2026: the 11 month ends before it, then the day itself.
DAYS = [
    "2025-12-31",
    "2026-01-31",
    "2026-02-28",
    "2026-03-31",
    "2026-04-30",
    "2026-05-31",
    "2026-06-30",
    "2026-07-31",
    "2026-08-31",
    "2026-09-30",
    "2026-10-31",
    TODAY,
]


def sheet(client, **params) -> dict:
    r = client.get(PATH, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def figures(day: dict) -> dict[str, int]:
    return {k: day[k] for k in FIGURES}


def owns(day: dict) -> int:
    return day["cash_cents"] + day["receivable_cents"]


def owes(day: dict) -> int:
    return (
        day["payable_cents"]
        + day["tax_payable_cents"]
        + day["owners_equity_cents"]
        + day["profit_cents"]
    )


def test_each_day_is_the_books_balances_on_it_and_both_sides_are_equal(client):
    """The issue's second criterion, on the sample data: every stop, every account."""
    body = sheet(client)
    assert body["on"] == TODAY
    assert [d["day"] for d in body["days"]] == DAYS
    for day in body["days"]:
        balances = {
            a["account"]: a["balance_cents"]
            for a in client.get("/api/accounting/accounts", params={"on": day["day"]}).json()
        }
        profit = -sum(v for k, v in balances.items() if k == "revenue" or k.startswith("expense_"))
        assert figures(day) == {
            "cash_cents": balances["cash"],
            "receivable_cents": balances["receivable"],
            "payable_cents": -balances["payable"],
            "tax_payable_cents": -balances["tax_payable"],
            "owners_equity_cents": -balances["owners_equity"],
            "profit_cents": profit,
        }, day["day"]
        assert owns(day) == owes(day), day["day"]
    # The sample year has figures to show, and a month with Cash below zero.
    assert all(owns(d) for d in body["days"][1:])
    assert any(d["cash_cents"] < 0 for d in body["days"])


def dollars(cents: int) -> str:
    """Whole dollars as the docs write them: -$8,903."""
    whole = (abs(cents) + 50) // 100
    return f"{'-' if cents < 0 else ''}${whole:,}"


def test_sample_data_md_gives_the_tests_date_s_figures(client):
    """sample-data.md's balance sheet paragraph twice had figures from a run on another day (the
    Balance sheet's M1, and Profit and loss's before it): each "-$8,903 at the end of February" and
    "at the end of January (-$4,403)" there must be Cash's or Profit to date's at that month's end on
    the tests' date, and the months it names below zero must be the ones that are."""
    text = SAMPLE_DATA.read_text(encoding="utf-8")
    paragraph = next(p for p in text.split("\n") if p.startswith("**The balance sheet.**"))
    months = {calendar.month_name[i]: i for i in range(1, 13)}
    ends = {int(d["day"][5:7]): d for d in sheet(client)["days"][:-1]}
    said = re.findall(r"(-?\$[\d,]+) at the end of (\w+)", paragraph) + [
        (amount, month)
        for month, amount in re.findall(r"at the end of (\w+) \((-?\$[\d,]+)\)", paragraph)
    ]
    assert len(said) >= 2, paragraph
    for amount, month in said:
        day = ends[months[month]]
        assert amount in (dollars(day["cash_cents"]), dollars(day["profit_cents"])), (amount, month)
    first, last = re.findall(r"below zero at the end of (\w+) to (\w+)", paragraph)[0]
    below = [calendar.month_name[int(d["day"][5:7])] for d in ends.values() if d["cash_cents"] < 0]
    assert (below[0], below[-1]) == (first, last), below


def test_an_empty_company_has_twelve_days_of_zeros(empty_client):
    days = sheet(empty_client)["days"]
    assert len(days) == 12
    assert all(not any(figures(d).values()) for d in days)


def send(client, org: int, issue_date: str, cents: int) -> None:
    line = {"description": "Steel shelving", "quantity": 1, "unit_price_cents": cents}
    body = {"organization_id": org, "issue_date": issue_date, "due_date": TODAY, "lines": [line]}
    invoice = client.post("/api/invoices", json=body).json()
    assert client.post(f"/api/invoices/{invoice['id']}/send").status_code == 200


def test_a_day_counts_the_entries_dated_on_it_and_none_after(empty_client):
    org = empty_client.post("/api/organizations", json={"name": "Acme Supply"}).json()["id"]
    send(empty_client, org, "2026-03-31", 40_000)
    send(empty_client, org, "2026-04-01", 7_000)
    days = {d["day"]: d for d in sheet(empty_client, on="2026-04-15")["days"]}
    assert days["2026-03-31"]["receivable_cents"] == 40_000
    assert days["2026-03-31"]["profit_cents"] == 40_000
    assert days["2026-04-15"]["receivable_cents"] == 47_000
    assert days["2026-02-28"]["receivable_cents"] == 0


def test_the_days_around_a_leap_february_and_a_year(empty_client):
    days = [d["day"] for d in sheet(empty_client, on="2028-03-10")["days"]]
    assert days[0] == "2027-04-30"
    assert days[-3:] == ["2028-01-31", "2028-02-29", "2028-03-10"]


def test_a_month_s_last_day_is_the_last_stop_once(empty_client):
    days = [d["day"] for d in sheet(empty_client, on="2026-06-30")["days"]]
    assert days[-2:] == ["2026-05-31", "2026-06-30"]
    assert len(set(days)) == 12


def test_a_bill_and_its_payment(empty_client):
    bill = add_bill(empty_client, bill_date="2026-03-10", amount_cents=125_050)
    assert empty_client.post(f"/api/bills/{bill['id']}/pay").status_code == 200
    day = sheet(empty_client, on="2026-03-31")["days"][-1]
    # Paid today (18 Nov), after 31 Mar: the bill is still owed at the end of March.
    assert figures(day) == {
        "cash_cents": 0,
        "receivable_cents": 0,
        "payable_cents": 125_050,
        "tax_payable_cents": 0,
        "owners_equity_cents": 0,
        "profit_cents": -125_050,
    }
    today = sheet(empty_client)["days"][-1]
    assert today["cash_cents"] == -125_050
    assert today["payable_cents"] == 0
    assert owns(today) == owes(today) == -125_050


def test_a_reversal_nets_out(empty_client):
    invoice = sent_invoice(empty_client, "2026-03-05")
    assert empty_client.delete(f"/api/invoices/{invoice['id']}").status_code == 204
    assert all(not any(figures(d).values()) for d in sheet(empty_client)["days"])


def test_a_bad_day_is_refused(empty_client):
    for on in ("2026-13-01", "soon", "0999-12-31"):
        r = empty_client.get(PATH, params={"on": on})
        assert r.status_code == 422, on
        assert r.json()["error"]["fields"] == {"on": "Choose a date"}, on


def test_the_earliest_day_still_names_its_months_in_four_digits(empty_client):
    days = [d["day"] for d in sheet(empty_client, on="1000-03-01")["days"]]
    assert days[:2] == ["0999-04-30", "0999-05-31"]
    assert days[-1] == "1000-03-01"
