"""Search: organizations, contacts and deals by part of their name, from the top bar."""

import unicodedata

from fastapi import APIRouter
from sqlalchemy import Select, select

from ordo import db
from ordo.companies import CompanyId
from ordo.crm.tables import contacts, deals, organizations

router = APIRouter(prefix="/search")

PER_KIND = 5


def fold(text: str) -> str:
    """Lower case, without letter marks, with the Turkish ı read as i: the frontend's fold()."""
    decomposed = unicodedata.normalize("NFD", text.lower())
    marks_off = "".join(ch for ch in decomposed if not unicodedata.category(ch).startswith("M"))
    return marks_off.replace("ı", "i")


def _matches(rows: list[dict], query: str) -> list[dict]:
    """The rows whose folded name holds the query: those that start with it first, then by name."""
    hits = [(fold(row["name"]), row) for row in rows]
    hits = [(name, row) for name, row in hits if query in name]
    hits.sort(key=lambda hit: (not hit[0].startswith(query), hit[0]))
    return [row for _, row in hits[:PER_KIND]]


def _kinds(company_id: int) -> dict[str, Select]:
    """Each kind's id, name and hint (an organization's industry, else the organization's
    name), from the company's records only."""

    def org_of(table):
        return (table.c.organization_id == organizations.c.id) & (
            organizations.c.company_id == company_id
        )

    return {
        "organizations": select(
            organizations.c.id, organizations.c.name, organizations.c.industry.label("hint")
        ).where(organizations.c.company_id == company_id),
        "contacts": select(contacts.c.id, contacts.c.name, organizations.c.name.label("hint"))
        .outerjoin(organizations, org_of(contacts))
        .where(contacts.c.company_id == company_id),
        "deals": select(deals.c.id, deals.c.name, organizations.c.name.label("hint"))
        .outerjoin(organizations, org_of(deals))
        .where(deals.c.company_id == company_id),
    }


# Matching happens here, not in SQL, so it folds the same way on SQLite and Postgres.
@router.get("")
def search(company_id: CompanyId, q: str = "") -> dict[str, list[dict]]:
    query = fold(q.strip())
    if not query:
        return {kind: [] for kind in _kinds(company_id)}
    with db.read() as conn:
        return {
            kind: _matches([dict(r._mapping) for r in conn.execute(names)], query)
            for kind, names in _kinds(company_id).items()
        }
