import tempfile
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, insert, select, update
from test_books_checks import check_the_books

from ordo import auth, db, seed
from ordo.accounting import journal
from ordo.accounting.journal import ACCOUNTS, Source
from ordo.accounting.tables import journal_entries, journal_lines
from ordo.billing import bills
from ordo.billing.tables import bills as bills_table
from ordo.billing.tables import invoice_lines, invoices
from ordo.companies import companies

TODAY = "2026-11-18"
AYSE, SAM = auth.AYSE.id, auth.SAM.id
COMPANY = 1
INVOICE = Source("invoice", 7, "INV-0007", COMPANY)
ISSUE_LINES = [("receivable", 5000, 0), ("revenue", 0, 5000)]
PAID_LINES = [("cash", 5000, 0), ("receivable", 0, 5000)]
BILL = {
    "number": "ASM-1001",
    "supplier": "Allied Steel Mills",
    "category": "raw_materials",
    "amount_cents": 125_050,
    "bill_date": "2026-11-10",
    "due_date": "2026-12-10",
    "notes": None,
}


@pytest.fixture
def conn():
    """A connection on a temp SQLite file with every table and one company whose books aren't
    opened, rolled back at the end."""
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    eng = db.make_engine(f"sqlite:///{path}")
    db.upgrade(eng)
    with eng.connect() as connection, connection.begin() as transaction:
        connection.execute(
            insert(companies).values(id=COMPANY, name="Books", created_at="x", updated_at="x")
        )
        yield connection
        transaction.rollback()
    eng.dispose()
    for suffix in ("", "-wal", "-shm"):
        Path(str(path) + suffix).unlink(missing_ok=True)


def entries(conn) -> list[dict]:
    rows = conn.execute(select(journal_entries).order_by(journal_entries.c.id)).mappings()
    return [dict(row) for row in rows]


def lines_of(conn, entry_id: int) -> list[tuple[str, int, int]]:
    rows = conn.execute(
        select(journal_lines).where(journal_lines.c.entry_id == entry_id).order_by("id")
    ).mappings()
    return [(row["account"], row["debit_cents"], row["credit_cents"]) for row in rows]


def add_user(conn, user_id="u1"):
    conn.execute(
        insert(db.users).values(
            id=user_id, email=f"{user_id}@ordo.local", name="Ayşe", created_at="x", updated_at="x"
        )
    )


def post_issue(conn, user_id=None, entry_date="2026-11-01"):
    return journal.post(
        conn,
        entry_date=entry_date,
        event="invoice_issued",
        source=INVOICE,
        lines=ISSUE_LINES,
        user_id=user_id,
    )


def test_post_writes_a_balanced_entry_with_its_source_and_author(conn):
    add_user(conn)

    entry_id = post_issue(conn, user_id="u1")

    [entry] = entries(conn)
    assert entry["id"] == entry_id
    assert entry["entry_date"] == "2026-11-01"
    assert entry["event"] == "invoice_issued"
    assert (entry["source_kind"], entry["source_id"], entry["source_label"]) == (
        "invoice",
        7,
        "INV-0007",
    )
    assert entry["reverses_id"] is None
    assert entry["created_by"] == "u1"
    assert entry["created_at"].startswith("2026-11-18T")
    assert lines_of(conn, entry_id) == ISSUE_LINES


def test_post_refuses_an_unbalanced_entry(conn):
    with pytest.raises(ValueError, match="doesn.t balance"):
        journal.post(
            conn,
            entry_date="2026-11-01",
            event="invoice_issued",
            source=INVOICE,
            lines=[("receivable", 5000, 0), ("revenue", 0, 4999)],
            user_id=None,
        )

    assert entries(conn) == []


def test_post_refuses_an_account_outside_the_chart(conn):
    with pytest.raises(ValueError, match="petty_cash"):
        journal.post(
            conn,
            entry_date="2026-11-01",
            event="invoice_issued",
            source=INVOICE,
            lines=[("petty_cash", 5000, 0), ("revenue", 0, 5000)],
            user_id=None,
        )

    assert entries(conn) == []


@pytest.mark.parametrize(
    "lines",
    [
        [("receivable", 5000, 5000), ("revenue", 0, 0)],
        [("receivable", -5000, 0), ("revenue", 0, -5000)],
    ],
    ids=["both sides", "negative"],
)
def test_post_refuses_a_line_with_both_sides_or_a_negative_amount(conn, lines):
    with pytest.raises(ValueError, match="line"):
        journal.post(
            conn,
            entry_date="2026-11-01",
            event="invoice_issued",
            source=INVOICE,
            lines=lines,
            user_id=None,
        )

    assert entries(conn) == []


def test_post_writes_nothing_for_a_zero_amount(conn):
    entry_id = journal.post(
        conn,
        entry_date="2026-11-01",
        event="invoice_issued",
        source=INVOICE,
        lines=[("receivable", 0, 0), ("revenue", 0, 0)],
        user_id=None,
    )

    assert entry_id is None
    assert entries(conn) == []


def test_reverse_swaps_debit_and_credit_on_the_same_date(conn):
    add_user(conn)
    post_issue(conn, entry_date="2026-11-01")
    paid_id = journal.post(
        conn,
        entry_date="2026-11-09",
        event="invoice_paid",
        source=INVOICE,
        lines=PAID_LINES,
        user_id=None,
    )

    journal.reverse(conn, source=INVOICE, event="invoice_paid", user_id="u1")

    reversal = entries(conn)[-1]
    assert reversal["event"] == "invoice_paid_reversed"
    assert reversal["entry_date"] == "2026-11-09"
    assert reversal["reverses_id"] == paid_id
    assert (reversal["source_kind"], reversal["source_id"]) == ("invoice", 7)
    assert reversal["source_label"] == "INV-0007"
    assert reversal["created_by"] == "u1"
    assert lines_of(conn, reversal["id"]) == [("cash", 0, 5000), ("receivable", 5000, 0)]


def test_reverse_without_a_live_entry_does_nothing(conn):
    journal.reverse(conn, source=INVOICE, event="invoice_paid", user_id=None)
    assert entries(conn) == []

    post_issue(conn)
    journal.reverse(conn, source=INVOICE, event="invoice_issued", user_id=None)
    journal.reverse(conn, source=INVOICE, event="invoice_issued", user_id=None)

    assert [entry["event"] for entry in entries(conn)] == [
        "invoice_issued",
        "invoice_issued_reversed",
    ]


def test_reverse_undoes_the_live_entry_when_the_event_happened_twice(conn):
    paid = [
        journal.post(
            conn,
            entry_date=day,
            event="invoice_paid",
            source=INVOICE,
            lines=PAID_LINES,
            user_id=None,
        )
        for day in ("2026-11-02", "2026-11-05")
    ]
    journal.reverse(conn, source=INVOICE, event="invoice_paid", user_id=None)
    journal.reverse(conn, source=INVOICE, event="invoice_paid", user_id=None)

    reversals = [entry for entry in entries(conn) if entry["reverses_id"] is not None]
    assert [entry["reverses_id"] for entry in reversals] == [paid[1], paid[0]]


def test_the_expense_accounts_match_the_bill_categories():
    assert ACCOUNTS[:6] == (
        "cash",
        "receivable",
        "payable",
        "tax_payable",
        "owners_equity",
        "revenue",
    )
    assert ACCOUNTS[6:] == tuple(f"expense_{category}" for category in bills.CATEGORIES)


# --- The opening


def add_invoice(conn, number, status, issue_date, paid_on=None, created_by=None):
    conn.execute(
        insert(invoices).values(
            id=number,
            company_id=COMPANY,
            number=number,
            issue_date=issue_date,
            due_date="2026-12-31",
            paid_on=paid_on,
            status=status,
            created_at="2026-10-01T09:00:00",
            updated_at="2026-10-01T09:00:00",
            created_by=created_by,
        )
    )
    conn.execute(
        insert(invoice_lines),
        [
            {
                "invoice_id": number,
                "position": 0,
                "description": "Pallet",
                "quantity": 2,
                "unit_price_cents": 1000 * number,
            },
            {
                "invoice_id": number,
                "position": 1,
                "description": "Wrap",
                "quantity": 1,
                "unit_price_cents": 50,
            },
        ],
    )


def add_bill(conn, number, category, paid_on=None, created_by=None):
    conn.execute(
        insert(bills_table).values(
            company_id=COMPANY,
            number=number,
            number_key=f"riverbank\n{number.lower()}",
            supplier="Riverbank",
            category=category,
            amount_cents=30_000,
            bill_date="2026-10-05",
            due_date="2026-11-05",
            paid_on=paid_on,
            created_at="2026-10-05T09:00:00",
            updated_at="2026-10-05T09:00:00",
            created_by=created_by,
        )
    )


def opened(conn) -> list[tuple]:
    return [
        (
            e["event"],
            e["source_kind"],
            e["source_label"],
            e["entry_date"],
            e["created_by"],
            lines_of(conn, e["id"]),
        )
        for e in entries(conn)
    ]


def test_open_books_writes_the_entries_of_the_records_already_there(conn):
    add_user(conn)
    add_invoice(conn, 1, "sent", "2026-10-01", created_by="u1")
    add_invoice(conn, 2, "paid", "2026-10-02", paid_on="2026-10-20")
    add_invoice(conn, 3, "draft", "2026-10-03", created_by="u1")
    add_bill(conn, "RB-1", "shipping", created_by="u1")
    add_bill(conn, "RB-2", "rent", paid_on="2026-10-25")

    journal.open_books(conn, COMPANY)

    assert opened(conn) == [
        (
            "invoice_issued",
            "invoice",
            "INV-0001",
            "2026-10-01",
            "u1",
            [("receivable", 2050, 0), ("revenue", 0, 2050)],
        ),
        (
            "invoice_issued",
            "invoice",
            "INV-0002",
            "2026-10-02",
            None,
            [("receivable", 4050, 0), ("revenue", 0, 4050)],
        ),
        (
            "invoice_paid",
            "invoice",
            "INV-0002",
            "2026-10-20",
            None,
            [("cash", 4050, 0), ("receivable", 0, 4050)],
        ),
        (
            "bill_added",
            "bill",
            "Riverbank RB-1",
            "2026-10-05",
            "u1",
            [("expense_shipping", 30_000, 0), ("payable", 0, 30_000)],
        ),
        (
            "bill_added",
            "bill",
            "Riverbank RB-2",
            "2026-10-05",
            None,
            [("expense_rent", 30_000, 0), ("payable", 0, 30_000)],
        ),
        (
            "bill_paid",
            "bill",
            "Riverbank RB-2",
            "2026-10-25",
            None,
            [("payable", 30_000, 0), ("cash", 0, 30_000)],
        ),
    ]
    assert opened_at(conn) == [COMPANY]
    stamp = select(companies.c.books_opened_at).where(companies.c.id == COMPANY)
    assert conn.execute(stamp).scalar_one().startswith(TODAY)


def test_the_sample_data_has_its_books(conn):
    conn.execute(delete(companies))
    seed.build(conn)

    (sample,) = opened_at(conn)
    assert entries(conn) != []
    check_the_books(conn, sample)


def forget_the_books() -> None:
    """Leave the records as a database from before the books has them: no entries, no mark."""
    with db.write() as c:
        c.execute(delete(journal_lines))
        c.execute(delete(journal_entries))
        c.execute(update(companies).values(books_opened_at=None))


def opened_at(conn) -> list[int]:
    """The companies whose books are opened."""
    stored = select(companies.c.id).where(companies.c.books_opened_at.is_not(None))
    return list(conn.execute(stored.order_by(companies.c.id)).scalars())


def test_open_books_if_new_runs_once(conn):
    add_invoice(conn, 1, "sent", "2026-10-01")

    assert journal.open_books_if_new(conn) is True
    after_the_first = entries(conn)
    assert journal.open_books_if_new(conn) is False

    assert len(after_the_first) == 1
    assert entries(conn) == after_the_first
    assert len(opened_at(conn)) == 1


def test_a_start_on_a_database_from_before_opens_its_books(client):
    forget_the_books()
    with db.read() as c:
        assert entries(c) == []
        assert opened_at(c) == []

    with TestClient(client.app), db.read() as c:
        opened = entries(c)
        assert opened != []
        assert len(opened_at(c)) == 1
        for company_id in opened_at(c):
            check_the_books(c, company_id)

    with TestClient(client.app), db.read() as c:
        assert entries(c) == opened


# --- The entries each action makes, through the API


def entries_of(kind: str, source_id: int) -> list[dict]:
    """The source's entries, oldest first, each with its lines."""
    with db.engine().connect() as c:
        rows = c.execute(
            select(journal_entries)
            .where(journal_entries.c.source_kind == kind, journal_entries.c.source_id == source_id)
            .order_by(journal_entries.c.id)
        ).mappings()
        return [{**row, "lines": lines_of(c, row["id"])} for row in rows]


def made(entry: dict) -> tuple:
    return (entry["event"], entry["entry_date"], entry["created_by"], entry["lines"])


def every_entry_id() -> list[int]:
    with db.engine().connect() as c:
        return list(c.execute(select(journal_entries.c.id)).scalars())


def first(client, path: str, *statuses: str) -> dict:
    return next(record for record in client.get(path).json() if record["status"] in statuses)


def issue_lines(total: int) -> list[tuple[str, int, int]]:
    return [("receivable", total, 0), ("revenue", 0, total)]


def invoice_paid_lines(total: int) -> list[tuple[str, int, int]]:
    return [("cash", total, 0), ("receivable", 0, total)]


def bill_lines(category: str, amount: int) -> list[tuple[str, int, int]]:
    return [(f"expense_{category}", amount, 0), ("payable", 0, amount)]


def bill_paid_lines(amount: int) -> list[tuple[str, int, int]]:
    return [("payable", amount, 0), ("cash", 0, amount)]


def swapped(lines: list[tuple[str, int, int]]) -> list[tuple[str, int, int]]:
    return [(account, credit, debit) for account, debit, credit in lines]


def test_sending_an_invoice_debits_receivable_and_credits_revenue_on_its_date(client):
    draft = first(client, "/api/invoices", "draft")
    assert entries_of("invoice", draft["id"]) == []

    assert client.post(f"/api/invoices/{draft['id']}/send").status_code == 200

    [entry] = entries_of("invoice", draft["id"])
    assert made(entry) == (
        "invoice_issued",
        draft["issue_date"],
        AYSE,
        issue_lines(draft["total_cents"]),
    )
    assert entry["source_label"] == f"INV-{draft['number']:04d}"


def test_paying_an_invoice_debits_cash_and_credits_receivable_on_the_day(client):
    invoice = first(client, "/api/invoices", "sent")

    assert client.post(f"/api/invoices/{invoice['id']}/pay").status_code == 200

    issued, paid = entries_of("invoice", invoice["id"])
    assert made(issued) == (
        "invoice_issued",
        invoice["issue_date"],
        None,
        issue_lines(invoice["total_cents"]),
    )
    assert made(paid) == ("invoice_paid", TODAY, AYSE, invoice_paid_lines(invoice["total_cents"]))


def test_unpaying_an_invoice_reverses_its_payment_on_the_payments_date(client, as_user):
    invoice = first(client, "/api/invoices", "paid")
    as_user(client, SAM)

    assert client.post(f"/api/invoices/{invoice['id']}/unpay").status_code == 200

    _, paid, reversal = entries_of("invoice", invoice["id"])
    assert made(reversal) == (
        "invoice_paid_reversed",
        invoice["paid_on"],
        SAM,
        swapped(invoice_paid_lines(invoice["total_cents"])),
    )
    assert reversal["reverses_id"] == paid["id"]


def test_deleting_a_paid_invoice_reverses_its_payment_then_its_issue(client):
    invoice = first(client, "/api/invoices", "paid")
    total = invoice["total_cents"]

    assert client.delete(f"/api/invoices/{invoice['id']}").status_code == 204

    issued, paid, *reversals = entries_of("invoice", invoice["id"])
    assert [made(entry) for entry in reversals] == [
        ("invoice_paid_reversed", invoice["paid_on"], AYSE, swapped(invoice_paid_lines(total))),
        ("invoice_issued_reversed", invoice["issue_date"], AYSE, swapped(issue_lines(total))),
    ]
    assert [entry["reverses_id"] for entry in reversals] == [paid["id"], issued["id"]]
    assert {entry["source_label"] for entry in reversals} == {f"INV-{invoice['number']:04d}"}


def test_deleting_a_sent_invoice_reverses_its_issue(client):
    invoice = first(client, "/api/invoices", "sent", "overdue")

    assert client.delete(f"/api/invoices/{invoice['id']}").status_code == 204

    issued, reversal = entries_of("invoice", invoice["id"])
    assert made(reversal) == (
        "invoice_issued_reversed",
        invoice["issue_date"],
        AYSE,
        swapped(issue_lines(invoice["total_cents"])),
    )
    assert reversal["reverses_id"] == issued["id"]


def test_editing_a_draft_invoice_makes_no_entry(client):
    before = every_entry_id()
    draft = client.get(f"/api/invoices/{first(client, '/api/invoices', 'draft')['id']}").json()
    lines = [
        {key: line[key] for key in ("product_id", "description", "quantity", "unit_price_cents")}
        for line in draft["lines"]
    ]
    lines[0]["quantity"] += 3
    body = {key: draft[key] for key in ("organization_id", "contact_id", "issue_date", "due_date")}
    assert client.put(f"/api/invoices/{draft['id']}", json={**body, "lines": lines}).is_success
    paid = first(client, "/api/invoices", "paid")
    assert client.post(f"/api/invoices/{paid['id']}/copy").status_code == 201
    quote = first(client, "/api/quotes", "sent")
    assert client.post(f"/api/quotes/{quote['id']}/accept").is_success
    assert client.post(f"/api/quotes/{quote['id']}/invoice").status_code == 201
    assert client.delete(f"/api/invoices/{draft['id']}").status_code == 204

    assert every_entry_id() == before


def test_adding_a_bill_debits_its_expense_and_credits_payable_on_its_date(client):
    bill = client.post("/api/bills", json=BILL).json()

    [entry] = entries_of("bill", bill["id"])
    assert made(entry) == ("bill_added", "2026-11-10", AYSE, bill_lines("raw_materials", 125_050))
    assert entry["source_label"] == "Allied Steel Mills ASM-1001"


@pytest.mark.parametrize(
    ("change", "category", "amount", "bill_date"),
    [
        ({"amount_cents": 99_000}, "raw_materials", 99_000, "2026-11-10"),
        ({"category": "rent"}, "rent", 125_050, "2026-11-10"),
        ({"bill_date": "2026-11-12"}, "raw_materials", 125_050, "2026-11-12"),
    ],
    ids=["amount", "category", "date"],
)
def test_changing_a_bills_amount_category_or_date_alone_moves_its_entry(
    client, change, category, amount, bill_date
):
    bill = client.post("/api/bills", json=BILL).json()

    assert client.put(f"/api/bills/{bill['id']}", json={**BILL, **change}).status_code == 200

    added, reversal, moved = entries_of("bill", bill["id"])
    assert made(reversal) == (
        "bill_added_reversed",
        "2026-11-10",
        AYSE,
        swapped(bill_lines("raw_materials", 125_050)),
    )
    assert reversal["reverses_id"] == added["id"]
    assert made(moved) == ("bill_added", bill_date, AYSE, bill_lines(category, amount))


def test_changing_a_paid_bills_amount_moves_both_its_entries(client):
    bill = first(client, "/api/bills", "paid")
    category = "rent" if bill["category"] != "rent" else "other"
    amount = bill["amount_cents"] + 5_000
    body = {key: bill[key] for key in BILL} | {"amount_cents": amount, "category": category}

    r = client.put(f"/api/bills/{bill['id']}", json=body)
    assert r.json()["status"] == "paid"

    added, paid, *moved = entries_of("bill", bill["id"])
    old = bill["amount_cents"]
    assert [made(entry) for entry in moved] == [
        (
            "bill_added_reversed",
            bill["bill_date"],
            AYSE,
            swapped(bill_lines(bill["category"], old)),
        ),
        ("bill_added", bill["bill_date"], AYSE, bill_lines(category, amount)),
        ("bill_paid_reversed", bill["paid_on"], AYSE, swapped(bill_paid_lines(old))),
        ("bill_paid", bill["paid_on"], AYSE, bill_paid_lines(amount)),
    ]
    assert (moved[0]["reverses_id"], moved[2]["reverses_id"]) == (added["id"], paid["id"])


def test_changing_a_paid_bills_category_alone_moves_only_its_addition(client):
    bill = first(client, "/api/bills", "paid")
    category = "rent" if bill["category"] != "rent" else "other"
    body = {key: bill[key] for key in BILL} | {"category": category}

    assert client.put(f"/api/bills/{bill['id']}", json=body).status_code == 200

    added, paid, *moved = entries_of("bill", bill["id"])
    amount = bill["amount_cents"]
    assert [made(entry) for entry in moved] == [
        (
            "bill_added_reversed",
            bill["bill_date"],
            AYSE,
            swapped(bill_lines(bill["category"], amount)),
        ),
        ("bill_added", bill["bill_date"], AYSE, bill_lines(category, amount)),
    ]
    assert moved[0]["reverses_id"] == added["id"]
    assert made(paid) == ("bill_paid", bill["paid_on"], None, bill_paid_lines(amount))


def test_changing_a_bills_notes_makes_no_entry(client):
    bill = first(client, "/api/bills", "paid")
    before = entries_of("bill", bill["id"])
    body = {key: bill[key] for key in BILL} | {
        "number": "NEW-1",
        "supplier": "Another Supplier",
        "due_date": "2026-12-31",
        "notes": "Checked",
    }

    assert client.put(f"/api/bills/{bill['id']}", json=body).status_code == 200

    assert entries_of("bill", bill["id"]) == before


def test_paying_a_bill_debits_payable_and_credits_cash_on_the_day(client):
    bill = first(client, "/api/bills", "unpaid", "overdue")

    assert client.post(f"/api/bills/{bill['id']}/pay").status_code == 200

    _, paid = entries_of("bill", bill["id"])
    assert made(paid) == ("bill_paid", TODAY, AYSE, bill_paid_lines(bill["amount_cents"]))


def test_unpaying_a_bill_reverses_its_payment_on_the_payments_date(client):
    bill = first(client, "/api/bills", "paid")

    assert client.post(f"/api/bills/{bill['id']}/unpay").status_code == 200

    _, paid, reversal = entries_of("bill", bill["id"])
    assert made(reversal) == (
        "bill_paid_reversed",
        bill["paid_on"],
        AYSE,
        swapped(bill_paid_lines(bill["amount_cents"])),
    )
    assert reversal["reverses_id"] == paid["id"]


def test_deleting_a_bill_reverses_its_payment_then_its_addition(client, as_user):
    bill = first(client, "/api/bills", "paid")
    as_user(client, SAM)

    assert client.delete(f"/api/bills/{bill['id']}").status_code == 204

    added, paid, *reversals = entries_of("bill", bill["id"])
    amount = bill["amount_cents"]
    assert [made(entry) for entry in reversals] == [
        ("bill_paid_reversed", bill["paid_on"], SAM, swapped(bill_paid_lines(amount))),
        (
            "bill_added_reversed",
            bill["bill_date"],
            SAM,
            swapped(bill_lines(bill["category"], amount)),
        ),
    ]
    assert [entry["reverses_id"] for entry in reversals] == [paid["id"], added["id"]]


def test_deleting_an_unpaid_bill_reverses_its_addition_only(client):
    bill = first(client, "/api/bills", "unpaid", "overdue")

    assert client.delete(f"/api/bills/{bill['id']}").status_code == 204

    added, reversal = entries_of("bill", bill["id"])
    assert made(reversal) == (
        "bill_added_reversed",
        bill["bill_date"],
        AYSE,
        swapped(bill_lines(bill["category"], bill["amount_cents"])),
    )
    assert reversal["reverses_id"] == added["id"]


@pytest.mark.parametrize(
    ("kind", "path", "unpaid"),
    [
        ("invoice", "/api/invoices", ("sent", "overdue")),
        ("bill", "/api/bills", ("unpaid", "overdue")),
    ],
)
def test_paying_unpaying_and_paying_again_leaves_one_live_payment(client, kind, path, unpaid):
    record = first(client, path, *unpaid)

    for action in ("pay", "unpay", "pay"):
        assert client.post(f"{path}/{record['id']}/{action}").status_code == 200

    all_entries = entries_of(kind, record["id"])
    payments = [entry for entry in all_entries if entry["event"].startswith(f"{kind}_paid")]
    assert [entry["event"] for entry in payments] == [
        f"{kind}_paid",
        f"{kind}_paid_reversed",
        f"{kind}_paid",
    ]
    assert payments[1]["reverses_id"] == payments[0]["id"]
    reversed_ids = {entry["reverses_id"] for entry in all_entries}
    live = [e for e in payments if e["event"] == f"{kind}_paid" and e["id"] not in reversed_ids]
    assert live == [payments[2]]


def test_a_failed_entry_leaves_the_change_undone(client, monkeypatch):
    draft = first(client, "/api/invoices", "draft")

    def fail(conn, **_):
        # The invoice is already sent in this transaction: only the rollback can undo it.
        stored = select(invoices.c.status).where(invoices.c.id == draft["id"])
        assert conn.execute(stored).scalar_one() == "sent"
        raise RuntimeError("The journal is down")

    monkeypatch.setattr(journal, "post", fail)

    with pytest.raises(RuntimeError, match="journal is down"):
        client.post(f"/api/invoices/{draft['id']}/send")

    assert client.get(f"/api/invoices/{draft['id']}").json()["status"] == "draft"
    assert entries_of("invoice", draft["id"]) == []
