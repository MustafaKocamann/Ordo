"""The journal: the chart of accounts, post and reverse, and each billing action's entries."""

from typing import NamedTuple

from sqlalchemy import Connection, insert, select, update

from ordo import settings
from ordo.accounting.tables import journal_entries, journal_lines
from ordo.companies import companies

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
    """The invoice or bill an entry comes from, kept by id and label after it's deleted.

    Its company is the company whose books the entry goes in.
    """

    kind: str
    id: int
    label: str
    company_id: int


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
    account outside the chart, a line with a negative amount or with both a debit and a credit,
    or debits that don't equal credits.
    """
    for account, debit, credit in lines:
        if account not in ACCOUNTS:
            raise ValueError(f"{account} isn't an account in the chart")
        if debit < 0 or credit < 0:
            raise ValueError(f"A line can't have a negative amount: {account}")
        if debit and credit:
            raise ValueError(f"A line can't have both a debit and a credit: {account}")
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
            entry.c.company_id == source.company_id,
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
            company_id=source.company_id,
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


def _invoice(invoice: dict) -> Source:
    return Source("invoice", invoice["id"], f"INV-{invoice['number']:04d}", invoice["company_id"])


def _bill(bill: dict) -> Source:
    return Source("bill", bill["id"], f"{bill['supplier']} {bill['number']}", bill["company_id"])


def invoice_issued(conn: Connection, invoice: dict, user_id: str | None) -> None:
    """Mark as sent: Receivable up and Revenue up by the total, on the invoice's date."""
    total = invoice["total_cents"]
    post(
        conn,
        entry_date=invoice["issue_date"],
        event="invoice_issued",
        source=_invoice(invoice),
        lines=[("receivable", total, 0), ("revenue", 0, total)],
        user_id=user_id,
    )


def invoice_paid(conn: Connection, invoice: dict, user_id: str | None) -> None:
    """Mark as paid: the total moves from Receivable to Cash, on the day it was paid."""
    total = invoice["total_cents"]
    post(
        conn,
        entry_date=invoice["paid_on"],
        event="invoice_paid",
        source=_invoice(invoice),
        lines=[("cash", total, 0), ("receivable", 0, total)],
        user_id=user_id,
    )


def invoice_unpaid(conn: Connection, invoice: dict, user_id: str | None) -> None:
    reverse(conn, source=_invoice(invoice), event="invoice_paid", user_id=user_id)


def invoice_deleted(conn: Connection, invoice: dict, user_id: str | None) -> None:
    """Deleting a sent or paid invoice voids it; a draft has nothing to reverse."""
    source = _invoice(invoice)
    reverse(conn, source=source, event="invoice_paid", user_id=user_id)
    reverse(conn, source=source, event="invoice_issued", user_id=user_id)


def bill_added(conn: Connection, bill: dict, user_id: str | None) -> None:
    """The bill's expense, owed to the supplier, on the bill's date."""
    amount = bill["amount_cents"]
    post(
        conn,
        entry_date=bill["bill_date"],
        event="bill_added",
        source=_bill(bill),
        lines=[(f"expense_{bill['category']}", amount, 0), ("payable", 0, amount)],
        user_id=user_id,
    )


def bill_paid(conn: Connection, bill: dict, user_id: str | None) -> None:
    amount = bill["amount_cents"]
    post(
        conn,
        entry_date=bill["paid_on"],
        event="bill_paid",
        source=_bill(bill),
        lines=[("payable", amount, 0), ("cash", 0, amount)],
        user_id=user_id,
    )


def bill_unpaid(conn: Connection, bill: dict, user_id: str | None) -> None:
    reverse(conn, source=_bill(bill), event="bill_paid", user_id=user_id)


def bill_changed(conn: Connection, old: dict, new: dict, user_id: str | None) -> None:
    """Move the entries a change to the amount, category or date makes wrong.

    A paid bill's payment moves too when the amount changes, or Payable would keep the old one.
    """
    if any(old[key] != new[key] for key in ("amount_cents", "category", "bill_date")):
        reverse(conn, source=_bill(new), event="bill_added", user_id=user_id)
        bill_added(conn, new, user_id)
    if new["paid_on"] and old["amount_cents"] != new["amount_cents"]:
        bill_unpaid(conn, new, user_id)
        bill_paid(conn, new, user_id)


def bill_deleted(conn: Connection, bill: dict, user_id: str | None) -> None:
    source = _bill(bill)
    reverse(conn, source=source, event="bill_paid", user_id=user_id)
    reverse(conn, source=source, event="bill_added", user_id=user_id)


def open_books(conn: Connection, company_id: int) -> None:
    """Write the entries of every invoice and bill the company already has, then mark its books
    opened.

    Each entry is dated as its action would date it and carries its record's own author.
    """
    # Imported here: billing imports this module, so this one can't import billing at its top.
    from ordo.billing.invoices import INVOICES
    from ordo.billing.tables import bills, invoices

    issued = INVOICES.select().where(
        invoices.c.company_id == company_id, invoices.c.status.in_(("sent", "paid"))
    )
    for row in conn.execute(issued.order_by(invoices.c.id)).mappings().all():
        invoice = dict(row)
        invoice_issued(conn, invoice, invoice["created_by"])
        if invoice["status"] == "paid":
            invoice_paid(conn, invoice, invoice["created_by"])
    own_bills = select(bills).where(bills.c.company_id == company_id).order_by(bills.c.id)
    for row in conn.execute(own_bills).mappings().all():
        bill = dict(row)
        bill_added(conn, bill, bill["created_by"])
        if bill["paid_on"]:
            bill_paid(conn, bill, bill["created_by"])
    conn.execute(
        update(companies)
        .where(companies.c.id == company_id)
        .values(books_opened_at=settings.now().isoformat())
    )


def open_books_if_new(conn: Connection) -> bool:
    """Open the books of each company that has none yet; returns whether it opened any.

    Only the company the migration to companies made from older data can be one: a company made
    since gets its books_opened_at as it's made.
    """
    waiting = select(companies.c.id).where(companies.c.books_opened_at.is_(None))
    company_ids = conn.execute(waiting.order_by(companies.c.id)).scalars().all()
    for company_id in company_ids:
        open_books(conn, company_id)
    return bool(company_ids)
