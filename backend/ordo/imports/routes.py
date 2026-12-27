"""The import's routes. Each takes the whole text again: the server keeps nothing between them."""

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from ordo import db, errors, settings
from ordo.companies import CompanyId
from ordo.imports import formats, parse, rows
from ordo.imports.formats import Kind, Mapping
from ordo.imports.parse import Table

router = APIRouter(prefix="/api/import")

WRONG_COLUMNS = "The mapping doesn't fit the columns"


class PreviewIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str
    kind: Kind | None = None
    mapping: Mapping | None = None


def fits(mapping: Mapping, table: Table) -> Mapping:
    if len(mapping.columns) != len(table.headers):
        raise errors.invalid({"mapping": WRONG_COLUMNS})
    return mapping


# A plain def, as every route here: FastAPI runs it in a worker thread.
@router.post("/preview")
def preview(body: PreviewIn, company_id: CompanyId):
    """What would happen to each row. Reads the company's records on one connection; writes
    nothing."""
    table = parse.read_table(body.text)
    guess = formats.guess(table, body.mapping.kind if body.mapping else body.kind)
    mapping = fits(body.mapping, table) if body.mapping else guess.mapping
    answer = {
        "columns": table.headers,
        "mapping": mapping.model_dump() if mapping else None,
        "settled": guess.settled,
        "model": settings.openrouter() is not None,
        "hints": guess.hints,
        "open": {},
        "counts": {"added": 0, "skipped": 0, "invalid": 0},
        "rows": [],
    }
    if mapping is None:
        return answer
    with db.engine().connect() as conn:
        found = rows.outcomes(conn, company_id, table, mapping)
    return answer | {
        "open": rows.open_values(table, mapping),
        "counts": rows.counts(found),
        "rows": [r.out() for r in found],
    }
