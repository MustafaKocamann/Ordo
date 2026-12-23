"""Every table of records belongs to a company (docs/specs/companies.md, Data model).

The guard for a table added later: it gets a NOT NULL, indexed company_id, or a place below with
the reason it has none.
"""

import pytest
from sqlalchemy import UniqueConstraint

from ordo import db

# Put every table on db.metadata.
from ordo.accounting import tables as accounting_tables  # noqa: F401
from ordo.billing import tables as billing_tables  # noqa: F401
from ordo.crm import tables  # noqa: F401

WITHOUT_A_COMPANY = {
    "users": "people are Ordo-wide; a record shows its author to its own company only",
    "ordo_meta": "the first start's marker is the database's",
    "companies": "the companies themselves",
    "memberships": "who belongs to which company",
    "quote_lines": "reached only through their quote",
    "invoice_lines": "reached only through their invoice",
    "journal_lines": "reached only through their entry",
}
RECORD_TABLES = [t for t in db.metadata.sorted_tables if t.name not in WITHOUT_A_COMPANY]


def test_every_table_without_a_company_is_a_table():
    assert set(WITHOUT_A_COMPANY) <= set(db.metadata.tables)
    assert len(RECORD_TABLES) == 9


@pytest.mark.parametrize("table", RECORD_TABLES, ids=lambda t: t.name)
def test_a_record_table_has_its_company(table):
    column = table.c.get("company_id")
    assert column is not None, f"{table.name} has no company_id"
    assert not column.nullable, f"{table.name}.company_id can be empty"
    assert {fk.column.table.name for fk in column.foreign_keys} == {"companies"}
    indexed = column.index or any(next(iter(index.columns)) is column for index in table.indexes)
    assert indexed, f"{table.name}.company_id has no index"


# An entry reverses at most one entry; ids are Ordo-wide, so this one may be too.
ORDO_WIDE = {("journal_entries", ("reverses_id",))}


@pytest.mark.parametrize("table", RECORD_TABLES, ids=lambda t: t.name)
def test_a_record_tables_unique_rules_hold_within_a_company(table):
    for constraint in table.constraints:
        if not isinstance(constraint, UniqueConstraint):
            continue
        columns = tuple(constraint.columns.keys())
        if (table.name, columns) in ORDO_WIDE:
            continue
        assert "company_id" in columns, f"{table.name}{columns} is unique across companies"
