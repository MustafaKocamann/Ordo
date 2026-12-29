"""`npm run books:check`: the frozen checks over every company in the app's database."""

import tempfile
import uuid
from pathlib import Path

from check_books import main
from sqlalchemy import insert, select

from ordo import db
from ordo.accounting.tables import journal_entries, journal_lines


def run(argv: list[str] | None = None) -> tuple[int, list[str]]:
    lines: list[str] = []
    return main(argv or [], out=lines.append), lines


def test_the_sample_data_passes_every_check(client):
    code, lines = run()
    assert code == 0
    assert lines[0].startswith("ok    1 ")
    assert all(line.startswith("ok    ") for line in lines[:-1])
    assert (
        lines[-1] == f"{len(lines) - 1} of {len(lines) - 1} companies' books pass the seven checks."
    )


def test_an_unbalanced_entry_fails_naming_the_check_and_the_company(client):
    with db.write() as conn:
        entry = conn.execute(
            select(journal_entries.c.id).where(journal_entries.c.company_id == 1).limit(1)
        ).scalar_one()
        conn.execute(
            insert(journal_lines).values(
                entry_id=entry, account="cash", debit_cents=1, credit_cents=0
            )
        )
    code, lines = run()
    assert code == 1
    failed = [line for line in lines if line.startswith("FAIL")]
    assert len(failed) == 1
    assert failed[0].startswith("FAIL  1 ")
    assert f"every_entry_balances: These entries don't balance: [{entry}]" in failed[0]
    assert lines[-1].startswith(f"{len(lines) - 2} of {len(lines) - 1} companies'")


def test_a_check_without_a_message_is_named(client):
    with db.write() as conn:
        conn.execute(
            insert(journal_entries).values(
                company_id=1,
                entry_date="2026-11-01",
                event="invoice_sent",
                source_kind="invoice",
                source_id=999_999,
                source_label="INV-9999",
                created_at="2026-11-01T09:00:00",
            )
        )
        entry = conn.execute(
            select(journal_entries.c.id).where(journal_entries.c.source_id == 999_999)
        ).scalar_one()
        conn.execute(
            insert(journal_lines).values(
                [
                    {
                        "entry_id": entry,
                        "account": "receivable",
                        "debit_cents": 500,
                        "credit_cents": 0,
                    },
                    {
                        "entry_id": entry,
                        "account": "revenue",
                        "debit_cents": 0,
                        "credit_cents": 500,
                    },
                ]
            )
        )
    code, lines = run()
    assert code == 1
    assert "receivable_equals_the_sent_invoices" in next(
        line for line in lines if line.startswith("FAIL")
    )


def test_local_mode_without_a_database_says_so(client, monkeypatch):
    missing = Path(tempfile.gettempdir()) / f"ordo-test-{uuid.uuid4().hex[:8]}.db"
    monkeypatch.setenv("ORDO_DB_PATH", str(missing))
    monkeypatch.setenv("ORDO_LOCAL", "")  # main sets it; the monkeypatch puts it back
    code, lines = run(["--local"])
    assert code == 1
    assert lines == [f"No local database at {missing}: start npm run dev:local once."]
    assert not missing.exists()
