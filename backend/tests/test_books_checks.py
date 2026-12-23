"""The books' seven checks, and the situations they must hold in.

Frozen: scripts/check-frozen.mjs keeps this file's hash, and no change may edit it
(docs/specs/testing.md). When a check fails, the code is wrong, not the check.
"""

import tempfile
import uuid
from datetime import date, timedelta
from pathlib import Path

import pytest
from sqlalchemy import Connection, func, insert, select

from ordo import db
from ordo.accounting import journal
from ordo.accounting.tables import journal_entries, journal_lines
from ordo.billing.tables import bills, invoice_lines, invoices
from ordo.companies import companies

# A line has no company of its own: it's in the books of its entry's company.
LINES = journal_lines.join(journal_entries, journal_lines.c.entry_id == journal_entries.c.id)


def every_entry_balances(conn: Connection, company_id: int) -> None:
    """Each entry's debits equal its credits."""
    unbalanced = (
        conn.execute(
            select(journal_lines.c.entry_id)
            .select_from(LINES)
            .where(journal_entries.c.company_id == company_id)
            .group_by(journal_lines.c.entry_id)
            .having(func.sum(journal_lines.c.debit_cents) != func.sum(journal_lines.c.credit_cents))
        )
        .scalars()
        .all()
    )
    assert unbalanced == [], f"These entries don't balance: {unbalanced}"


def all_debits_equal_all_credits(conn: Connection, company_id: int) -> None:
    debits, credits = conn.execute(
        select(
            func.coalesce(func.sum(journal_lines.c.debit_cents), 0),
            func.coalesce(func.sum(journal_lines.c.credit_cents), 0),
        )
        .select_from(LINES)
        .where(journal_entries.c.company_id == company_id)
    ).one()
    assert debits == credits


def balance(conn: Connection, company_id: int, account: str) -> int:
    """The account's debits minus its credits, over every entry of the company's."""
    return conn.execute(
        select(
            func.coalesce(func.sum(journal_lines.c.debit_cents - journal_lines.c.credit_cents), 0)
        )
        .select_from(LINES)
        .where(journal_entries.c.company_id == company_id, journal_lines.c.account == account)
    ).scalar_one()


def invoice_totals(conn: Connection, company_id: int, *statuses: str) -> int:
    """The totals of the company's invoices stored with one of these statuses."""
    return conn.execute(
        select(
            func.coalesce(func.sum(invoice_lines.c.quantity * invoice_lines.c.unit_price_cents), 0)
        )
        .select_from(invoice_lines.join(invoices, invoice_lines.c.invoice_id == invoices.c.id))
        .where(invoices.c.company_id == company_id, invoices.c.status.in_(statuses))
    ).scalar_one()


def receivable_equals_the_sent_invoices(conn: Connection, company_id: int) -> None:
    """Receivable equals the totals of the sent invoices, overdue ones included."""
    # Overdue is shown, never stored: an overdue invoice is stored as sent.
    assert balance(conn, company_id, "receivable") == invoice_totals(conn, company_id, "sent")


def payable_equals_the_unpaid_bills(conn: Connection, company_id: int) -> None:
    unpaid = conn.execute(
        select(func.coalesce(func.sum(bills.c.amount_cents), 0)).where(
            bills.c.company_id == company_id, bills.c.paid_on.is_(None)
        )
    ).scalar_one()
    assert -balance(conn, company_id, "payable") == unpaid


def cash_equals_the_paid_invoices_minus_the_paid_bills(conn: Connection, company_id: int) -> None:
    """Cash over every entry, whatever its date: Ordo has no opening balance."""
    paid_bills = conn.execute(
        select(func.coalesce(func.sum(bills.c.amount_cents), 0)).where(
            bills.c.company_id == company_id, bills.c.paid_on.is_not(None)
        )
    ).scalar_one()
    paid_invoices = invoice_totals(conn, company_id, "paid")
    assert balance(conn, company_id, "cash") == paid_invoices - paid_bills


def revenue_equals_the_sent_and_paid_invoices(conn: Connection, company_id: int) -> None:
    assert -balance(conn, company_id, "revenue") == invoice_totals(conn, company_id, "sent", "paid")


def each_expense_equals_its_bills(conn: Connection, company_id: int) -> None:
    """Each expense account equals its category's bills, paid or not; one with no bills is zero."""
    by_category = dict(
        conn.execute(
            select(bills.c.category, func.sum(bills.c.amount_cents))
            .where(bills.c.company_id == company_id)
            .group_by(bills.c.category)
        ).all()
    )
    expenses = [account for account in journal.ACCOUNTS if account.startswith("expense_")]
    categories = {account.removeprefix("expense_") for account in expenses}
    assert set(by_category) <= categories, (
        f"Bills outside the chart: {set(by_category) - categories}"
    )
    for account in expenses:
        expected = by_category.get(account.removeprefix("expense_"), 0)
        assert balance(conn, company_id, account) == expected, account


def check_the_books(conn: Connection, company_id: int) -> None:
    """All seven checks, on one company's books."""
    every_entry_balances(conn, company_id)
    all_debits_equal_all_credits(conn, company_id)
    receivable_equals_the_sent_invoices(conn, company_id)
    payable_equals_the_unpaid_bills(conn, company_id)
    cash_equals_the_paid_invoices_minus_the_paid_bills(conn, company_id)
    revenue_equals_the_sent_and_paid_invoices(conn, company_id)
    each_expense_equals_its_bills(conn, company_id)


def the_books_hold() -> None:
    """All seven checks on each company's books in the app's database."""
    with db.engine().connect() as conn:
        company_ids = conn.execute(select(companies.c.id)).scalars().all()
        assert company_ids, "The database has no company"
        for company_id in company_ids:
            check_the_books(conn, company_id)


COMPANY = 1


@pytest.fixture
def conn():
    """A connection on a temp SQLite file with every table and one company, rolled back at the end."""
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    eng = db.make_engine(f"sqlite:///{path}")
    db.upgrade(eng)
    with eng.connect() as connection, connection.begin() as transaction:
        connection.execute(
            insert(companies).values(
                id=COMPANY,
                name="Checks",
                created_at="2026-10-01T09:00:00",
                updated_at="2026-10-01T09:00:00",
            )
        )
        yield connection
        transaction.rollback()
    eng.dispose()
    for suffix in ("", "-wal", "-shm"):
        Path(str(path) + suffix).unlink(missing_ok=True)


def first(client, path: str, *statuses: str) -> dict:
    """The first record the list at path shows with one of these statuses."""
    found = [record for record in client.get(path).json() if record["status"] in statuses]
    assert found, f"No record at {path} with the status {' or '.join(statuses)}"
    return found[0]


def act(client, method: str, path: str, body: dict | None = None) -> None:
    r = client.request(method, path, json=body)
    assert r.is_success, r.text


def bill_body(bill: dict, **changes) -> dict:
    fields = ("number", "supplier", "category", "amount_cents", "bill_date", "due_date", "notes")
    return {**{field: bill[field] for field in fields}, **changes}


def another_category(category: str) -> str:
    return "rent" if category != "rent" else "other"


def days_from(day: str, days: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=days)).isoformat()


# --- The sample data, and a database opened by open_books


def test_the_sample_data(client):
    the_books_hold()


def test_a_database_opened_by_open_books(conn):
    for number, status, issued, paid_on in (
        (1, "draft", "2026-10-01", None),
        (2, "sent", "2026-10-02", None),
        (3, "paid", "2026-10-03", "2026-10-20"),
        (4, "sent", "2027-01-15", None),  # dated after today
    ):
        conn.execute(
            insert(invoices).values(
                id=number,
                company_id=COMPANY,
                number=number,
                issue_date=issued,
                due_date="2027-02-01",
                paid_on=paid_on,
                status=status,
                created_at="2026-10-01T09:00:00",
                updated_at="2026-10-01T09:00:00",
            )
        )
        conn.execute(
            insert(invoice_lines),
            [
                {
                    "invoice_id": number,
                    "position": position,
                    "description": "Pallet",
                    "quantity": 3,
                    "unit_price_cents": 1250 * number + position,
                }
                for position in range(2)
            ],
        )
    for number, category, paid_on in (
        ("B-1", "rent", None),
        ("B-2", "shipping", "2026-10-25"),
    ):
        conn.execute(
            insert(bills).values(
                company_id=COMPANY,
                number=number,
                number_key=f"supplier\n{number.lower()}",
                supplier="Supplier",
                category=category,
                amount_cents=48_250,
                bill_date="2026-10-10",
                due_date="2026-11-10",
                paid_on=paid_on,
                created_at="2026-10-10T09:00:00",
                updated_at="2026-10-10T09:00:00",
            )
        )

    journal.open_books(conn, COMPANY)

    check_the_books(conn, COMPANY)


# --- After each action, through the API


def test_after_sending_an_invoice(client):
    invoice = first(client, "/api/invoices", "draft")
    act(client, "POST", f"/api/invoices/{invoice['id']}/send")
    the_books_hold()


def test_after_paying_an_invoice(client):
    invoice = first(client, "/api/invoices", "sent", "overdue")
    act(client, "POST", f"/api/invoices/{invoice['id']}/pay")
    the_books_hold()


def test_after_unpaying_an_invoice(client):
    invoice = first(client, "/api/invoices", "paid")
    act(client, "POST", f"/api/invoices/{invoice['id']}/unpay")
    the_books_hold()


def test_after_paying_an_invoice_unpaying_it_and_paying_it_again(client):
    invoice = first(client, "/api/invoices", "sent", "overdue")
    for action in ("pay", "unpay", "pay"):
        act(client, "POST", f"/api/invoices/{invoice['id']}/{action}")
    the_books_hold()


def test_after_editing_and_deleting_a_draft_invoice(client):
    invoice = client.get(f"/api/invoices/{first(client, '/api/invoices', 'draft')['id']}").json()
    lines = [
        {key: line[key] for key in ("product_id", "description", "quantity", "unit_price_cents")}
        for line in invoice["lines"]
    ]
    lines[0]["quantity"] += 5
    body = {
        key: invoice[key]
        for key in ("organization_id", "contact_id", "issue_date", "due_date", "notes")
    }
    act(client, "PUT", f"/api/invoices/{invoice['id']}", {**body, "lines": lines})
    the_books_hold()
    act(client, "DELETE", f"/api/invoices/{invoice['id']}")
    the_books_hold()


def test_after_deleting_a_sent_invoice(client):
    invoice = first(client, "/api/invoices", "sent", "overdue")
    act(client, "DELETE", f"/api/invoices/{invoice['id']}")
    the_books_hold()


def test_after_deleting_a_paid_invoice(client):
    invoice = first(client, "/api/invoices", "paid")
    act(client, "DELETE", f"/api/invoices/{invoice['id']}")
    the_books_hold()


def test_after_adding_a_bill(client):
    act(
        client,
        "POST",
        "/api/bills",
        {
            "number": "CHK-1",
            "supplier": "Checkpoint Supplies",
            "category": "equipment",
            "amount_cents": 73_515,
            "bill_date": "2026-11-12",
            "due_date": "2026-12-12",
        },
    )
    the_books_hold()


def test_after_changing_an_unpaid_bills_amount_category_and_date(client):
    bill = first(client, "/api/bills", "unpaid", "overdue")
    body = bill_body(
        bill,
        amount_cents=bill["amount_cents"] + 12_345,
        category=another_category(bill["category"]),
        bill_date=days_from(bill["bill_date"], -1),
    )
    act(client, "PUT", f"/api/bills/{bill['id']}", body)
    the_books_hold()


def test_after_changing_a_paid_bills_amount_and_category(client):
    bill = first(client, "/api/bills", "paid")
    body = bill_body(
        bill,
        amount_cents=bill["amount_cents"] + 12_345,
        category=another_category(bill["category"]),
    )
    act(client, "PUT", f"/api/bills/{bill['id']}", body)
    the_books_hold()


def test_after_changing_a_bills_number_supplier_due_date_and_notes(client):
    bill = first(client, "/api/bills", "paid")
    body = bill_body(
        bill,
        number=f"{bill['number']}-A",
        supplier=f"{bill['supplier']} Ltd",
        due_date=days_from(bill["due_date"], 1),
        notes="Checked against the delivery note.",
    )
    act(client, "PUT", f"/api/bills/{bill['id']}", body)
    the_books_hold()


def test_after_paying_a_bill(client):
    bill = first(client, "/api/bills", "unpaid", "overdue")
    act(client, "POST", f"/api/bills/{bill['id']}/pay")
    the_books_hold()


def test_after_unpaying_a_bill(client):
    bill = first(client, "/api/bills", "paid")
    act(client, "POST", f"/api/bills/{bill['id']}/unpay")
    the_books_hold()


def test_after_paying_a_bill_unpaying_it_and_paying_it_again(client):
    bill = first(client, "/api/bills", "unpaid", "overdue")
    for action in ("pay", "unpay", "pay"):
        act(client, "POST", f"/api/bills/{bill['id']}/{action}")
    the_books_hold()


def test_after_deleting_an_unpaid_bill(client):
    bill = first(client, "/api/bills", "unpaid", "overdue")
    act(client, "DELETE", f"/api/bills/{bill['id']}")
    the_books_hold()


def test_after_deleting_a_paid_bill(client):
    bill = first(client, "/api/bills", "paid")
    act(client, "DELETE", f"/api/bills/{bill['id']}")
    the_books_hold()
