"""Aged balances: who owes us and whom we owe at the end of a day, by how long each is past due."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import Connection, func, select

from ordo import db
from ordo.accounting.reports import LINES, OnQuery, entry, line
from ordo.billing.tables import bills, invoices
from ordo.companies import CompanyId
from ordo.crm.organizations import name_key
from ordo.crm.search import fold
from ordo.crm.tables import organizations

router = APIRouter(prefix="/accounting")

# The buckets, from calm to alarm, each with the most days past due it holds.
BUCKETS = (
    ("not_due", 0),
    ("days_1_30", 30),
    ("days_31_60", 60),
    ("days_61_90", 90),
    ("days_over_90", None),
)
# The invoices whose organization was deleted: they're still owed, so they still count.
NO_ORGANIZATION = "none"


def bucket(days_overdue: int) -> str:
    """The bucket of a document this many days past its due date; zero or less is not yet due."""
    for key, most in BUCKETS:
        if most is None or days_overdue <= most:
            return key
    raise AssertionError("unreachable")


def _open_amounts(conn: Connection, company_id: int, on: str) -> dict[tuple[str, int], int]:
    """What each invoice still owes on Receivable, and each bill on Payable, at the end of `on`.

    From the books: an invoice's Receivable lines' debits less credits, a bill's Payable lines'
    credits less debits, up to the day. A paid, deleted or later document nets to zero. One paid
    before its own date (its payment on the day or before, its issue or bill entry after it) is
    below zero, paid ahead, and is kept, so each view's total is Receivable or Payable in the books.
    """
    rows = conn.execute(
        select(
            entry.c.source_kind,
            entry.c.source_id,
            line.c.account,
            func.sum(line.c.debit_cents - line.c.credit_cents).label("net_cents"),
        )
        .select_from(LINES)
        .where(
            entry.c.company_id == company_id,
            entry.c.entry_date <= on,
            line.c.account.in_(("receivable", "payable")),
        )
        .group_by(entry.c.source_kind, entry.c.source_id, line.c.account)
    )
    owed = {}
    for r in rows:
        if not r.net_cents:
            continue
        if (r.source_kind, r.account) == ("invoice", "receivable"):
            owed["invoice", r.source_id] = int(r.net_cents)
        elif (r.source_kind, r.account) == ("bill", "payable"):
            owed["bill", r.source_id] = -int(r.net_cents)
    return owed


def _document(kind: str, doc_id: int, label: str, issued: str, due: str, cents: int, on: date):
    days = (on - date.fromisoformat(due)).days
    return {
        "kind": kind,
        "id": doc_id,
        "label": label,
        "issue_date": issued,
        "due_date": due,
        "days_overdue": days,
        "bucket": bucket(days),
        "amount_cents": cents,
    }


def _sums(documents: list[dict]) -> dict:
    buckets = {key: 0 for key, _ in BUCKETS}
    for d in documents:
        buckets[d["bucket"]] += d["amount_cents"]
    return {"buckets": buckets, "total_cents": sum(buckets.values())}


def _view(groups: dict[str, dict]) -> dict:
    """The rows, oldest unpaid debt first (then the larger amount, then the name), and the totals."""
    rows = []
    for key, g in groups.items():
        docs = sorted(g["documents"], key=lambda d: (d["due_date"], d["id"]))
        rows.append(
            {
                "key": key,
                "name": g["name"],
                "organization_id": g["organization_id"],
                **_sums(docs),
                "documents": docs,
            }
        )
    rows.sort(
        key=lambda r: (r["documents"][0]["due_date"], -r["total_cents"], fold(r["name"] or ""))
    )
    return {"rows": rows, "totals": _sums([d for r in rows for d in r["documents"]])}


def aged_balances(conn: Connection, company_id: int, on: str) -> dict:
    """Both views at the end of `on`, from three queries whatever the number of documents."""
    owed = _open_amounts(conn, company_id, on)
    day = date.fromisoformat(on)
    customers: dict[str, dict] = {}
    for inv in conn.execute(
        select(
            invoices.c.id,
            invoices.c.number,
            invoices.c.organization_id,
            invoices.c.issue_date,
            invoices.c.due_date,
            organizations.c.name,
        )
        .select_from(
            invoices.outerjoin(organizations, organizations.c.id == invoices.c.organization_id)
        )
        .where(
            invoices.c.company_id == company_id,
            invoices.c.id.in_([i for kind, i in owed if kind == "invoice"]),
        )
    ):
        key = NO_ORGANIZATION if inv.organization_id is None else str(inv.organization_id)
        g = customers.setdefault(
            key, {"name": inv.name, "organization_id": inv.organization_id, "documents": []}
        )
        label = f"INV-{inv.number:04d}"
        cents = owed["invoice", inv.id]
        g["documents"].append(
            _document("invoice", inv.id, label, inv.issue_date, inv.due_date, cents, day)
        )
    suppliers: dict[str, dict] = {}
    newest: dict[str, tuple[str, int]] = {}
    for b in conn.execute(
        select(
            bills.c.id, bills.c.number, bills.c.supplier, bills.c.bill_date, bills.c.due_date
        ).where(
            bills.c.company_id == company_id,
            bills.c.id.in_([i for kind, i in owed if kind == "bill"]),
        )
    ):
        # One supplier however its bills spell it, as a bill's number is kept unique; named as
        # its newest bill spells it.
        key = name_key(b.supplier)
        g = suppliers.setdefault(
            key, {"name": b.supplier, "organization_id": None, "documents": []}
        )
        if (b.bill_date, b.id) > newest.get(key, ("", 0)):
            newest[key] = (b.bill_date, b.id)
            g["name"] = b.supplier
        cents = owed["bill", b.id]
        g["documents"].append(
            _document("bill", b.id, b.number, b.bill_date, b.due_date, cents, day)
        )
    return {"on": on, "receivable": _view(customers), "payable": _view(suppliers)}


@router.get("/aged-balances")
def aged_balances_on(q: Annotated[OnQuery, Query()], company_id: CompanyId):
    with db.read() as conn:
        return aged_balances(conn, company_id, str(q.on))
