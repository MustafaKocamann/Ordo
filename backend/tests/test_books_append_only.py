"""Only db._write_all, the reset behind a first start, may update or delete the books' rows.

Everywhere else an entry is cancelled by a reversing entry (docs/specs/accounting.md), so one
`update(journal_lines)` or `delete(entries)` slipped into the code would make the history editable.
"""

import re
from pathlib import Path

ORDO = Path(__file__).resolve().parents[1] / "ordo"
ALLOWED = ORDO / "db.py"

# The table objects by the names the code gives them: reports.py calls them entry and line. Plain
# `lines` and `entries` aren't here, since billing and the products use them for other things.
BOOKS = r"(?:journal_entries|journal_lines|entry|line)"
CHANGES_THE_BOOKS = [
    re.compile(rf"\b(?:update|delete)\(\s*{BOOKS}\b"),
    re.compile(rf"\b{BOOKS}(?:\.c)?\.(?:update|delete)\("),
    re.compile(r"\b(?:update\s+journal_|delete\s+from\s+journal_)", re.IGNORECASE),
]


def changes_the_books(source: str) -> list[str]:
    return [m.group(0) for pattern in CHANGES_THE_BOOKS for m in pattern.finditer(source)]


def test_the_patterns_catch_every_way_to_change_a_row():
    for text in (
        "conn.execute(update(journal_lines).values(debit_cents=0))",
        "conn.execute(delete(entry).where(entry.c.id == 1))",
        "journal_entries.delete()",
        "line.update().values(account='cash')",
        'conn.execute(text("UPDATE journal_lines SET debit_cents = 0"))',
        'conn.exec_driver_sql("delete from journal_entries")',
    ):
        assert changes_the_books(text), text
    for text in (
        "conn.execute(insert(journal_lines).values(account='cash'))",
        "conn.execute(select(journal_entries))",
        "conn.execute(update(deals).values(stage='won'))",
        'sa.ForeignKey("journal_entries.id", ondelete="CASCADE")',
    ):
        assert not changes_the_books(text), text


def test_only_the_first_start_reset_updates_or_deletes_the_books():
    sources = sorted(ORDO.rglob("*.py"))
    assert ALLOWED in sources
    offending = {
        str(path.relative_to(ORDO)): found
        for path in sources
        if path != ALLOWED and (found := changes_the_books(path.read_text(encoding="utf-8")))
    }
    assert offending == {}
