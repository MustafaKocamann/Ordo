import tempfile
import uuid
from pathlib import Path

import pytest
from sqlalchemy import insert, select

from ordo import db
from ordo.accounting import journal
from ordo.accounting.journal import ACCOUNTS, Source
from ordo.accounting.tables import journal_entries, journal_lines
from ordo.billing import bills

INVOICE = Source("invoice", 7, "INV-0007")
ISSUE_LINES = [("receivable", 5000, 0), ("revenue", 0, 5000)]
PAID_LINES = [("cash", 5000, 0), ("receivable", 0, 5000)]


@pytest.fixture
def conn():
    """A connection on a temp SQLite file with every table, rolled back at the end."""
    path = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    eng = db.make_engine(f"sqlite:///{path}")
    db.upgrade(eng)
    with eng.connect() as connection, connection.begin() as transaction:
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
    conn.execute(
        insert(db.users).values(
            id="u1", email="a@ordo.local", name="Ayşe", created_at="x", updated_at="x"
        )
    )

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
    post_issue(conn, entry_date="2026-11-01")
    paid_id = journal.post(
        conn,
        entry_date="2026-11-09",
        event="invoice_paid",
        source=INVOICE,
        lines=PAID_LINES,
        user_id=None,
    )

    journal.reverse(conn, source=INVOICE, event="invoice_paid", user_id=None)

    reversal = entries(conn)[-1]
    assert reversal["event"] == "invoice_paid_reversed"
    assert reversal["entry_date"] == "2026-11-09"
    assert reversal["reverses_id"] == paid_id
    assert (reversal["source_kind"], reversal["source_id"]) == ("invoice", 7)
    assert reversal["source_label"] == "INV-0007"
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
