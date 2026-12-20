"""The journal: the chart of accounts and the two ways to write to it, post and reverse."""

from typing import NamedTuple

from sqlalchemy import Connection, insert, select

from ordo import settings
from ordo.accounting.tables import journal_entries, journal_lines

# The ten expense keys repeat billing's bill categories: billing imports this module, so this
# one can't import them. A test keeps the two lists equal.
ACCOUNTS: tuple[str, ...] = (
    "cash",
    "receivable",
    "payable",
    "tax_payable",
    "owners_equity",
    "revenue",
    "expense_inventory",
    "expense_raw_materials",
    "expense_shipping",
    "expense_utilities",
    "expense_rent",
    "expense_software",
    "expense_equipment",
    "expense_professional_services",
    "expense_office_supplies",
    "expense_other",
)


class Source(NamedTuple):
    """The invoice or bill an entry comes from, kept by id and label after it's deleted."""

    kind: str
    id: int
    label: str


def post(
    conn: Connection,
    *,
    entry_date: str,
    event: str,
    source: Source,
    lines: list[tuple[str, int, int]],
    user_id: str | None,
) -> int | None:
    """Write one entry of (account, debit, credit) lines and return its id.

    Writes nothing and returns None when the entry's amount is zero. Raises ValueError for an
    account outside the chart, or debits that don't equal credits.
    """
    for account, _, _ in lines:
        if account not in ACCOUNTS:
            raise ValueError(f"{account} isn't an account in the chart")
    debits = sum(debit for _, debit, _ in lines)
    credits = sum(credit for _, _, credit in lines)
    if debits != credits:
        raise ValueError(f"The entry doesn't balance: debits {debits}, credits {credits}")
    if debits == 0:
        return None
    return _write(conn, entry_date, event, source, lines, None, user_id)


def reverse(conn: Connection, *, source: Source, event: str, user_id: str | None) -> None:
    """Undo the source's live entry for this event with a mirror entry; does nothing without one."""
    entry = journal_entries
    reversed_by = journal_entries.alias("reversed_by")
    live = (
        select(entry)
        .where(
            entry.c.source_kind == source.kind,
            entry.c.source_id == source.id,
            entry.c.event == event,
            ~select(reversed_by.c.id).where(reversed_by.c.reverses_id == entry.c.id).exists(),
        )
        .order_by(entry.c.id.desc())
        .limit(1)
    )
    original = conn.execute(live).mappings().first()
    if original is None:
        return
    rows = conn.execute(
        select(journal_lines.c.account, journal_lines.c.debit_cents, journal_lines.c.credit_cents)
        .where(journal_lines.c.entry_id == original["id"])
        .order_by(journal_lines.c.id)
    )
    swapped = [(account, credit, debit) for account, debit, credit in rows]
    _write(
        conn,
        original["entry_date"],
        f"{event}_reversed",
        source,
        swapped,
        original["id"],
        user_id,
    )


def _write(
    conn: Connection,
    entry_date: str,
    event: str,
    source: Source,
    lines: list[tuple[str, int, int]],
    reverses_id: int | None,
    user_id: str | None,
) -> int:
    entry_id = conn.execute(
        insert(journal_entries)
        .values(
            entry_date=entry_date,
            event=event,
            source_kind=source.kind,
            source_id=source.id,
            source_label=source.label,
            reverses_id=reverses_id,
            created_at=settings.now().isoformat(),
            created_by=user_id,
        )
        .returning(journal_entries.c.id)
    ).scalar_one()
    conn.execute(
        insert(journal_lines),
        [
            {"entry_id": entry_id, "account": account, "debit_cents": debit, "credit_cents": credit}
            for account, debit, credit in lines
        ],
    )
    return entry_id
