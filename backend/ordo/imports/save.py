"""Writing an import's rows to add, on the commit's one write connection."""

from typing import Any

from sqlalchemy import Connection, Table, insert

from ordo import settings
from ordo.auth import User, created
from ordo.crm.deals import put_on_top
from ordo.crm.tables import contacts, deals, organizations, products
from ordo.imports.formats import Kind
from ordo.imports.rows import Row

TABLES: dict[Kind, Table] = {
    "organizations": organizations,
    "contacts": contacts,
    "deals": deals,
    "products": products,
}


def insert_one(conn: Connection, table: Table, values: dict[str, Any]) -> int:
    return conn.execute(insert(table).values(**values).returning(table.c.id)).scalar_one()


def save(
    conn: Connection, user: User, company_id: int, kind: Kind, to_add: list[Row]
) -> list[dict]:
    """Insert every row to add, as the importer, in the company. New deals go to the top of their
    stage's column in the file's order, as a deal made in its form goes to the top."""
    table = TABLES[kind]
    stamp = created(user, settings.now())
    extra: dict[str, Any] = {"position": 0} if kind == "deals" else {}
    added: list[dict] = []
    by_stage: dict[str, list[int]] = {}
    for row in to_add:
        assert row.insert is not None
        values = {**row.insert, **extra, "company_id": company_id, **stamp}
        new_id = insert_one(conn, table, values)
        added.append({"line": row.line, "id": new_id, "name": values["name"]})
        if kind == "deals":
            by_stage.setdefault(str(row.insert["stage"]), []).append(new_id)
    for stage, ids in by_stage.items():
        put_on_top(conn, company_id, stage, ids)
    return added
