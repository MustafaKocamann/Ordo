"""The import's routes. Each takes the whole text again: the server keeps nothing between them."""

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from ordo import db, errors, settings
from ordo.auth import CurrentUser
from ordo.companies import CompanyId
from ordo.errors import ApiError
from ordo.imports import formats, parse, plan, rows, save
from ordo.imports.formats import Kind, Mapping
from ordo.imports.parse import Table

router = APIRouter(prefix="/api/import")

WRONG_COLUMNS = "The mapping doesn't fit the columns"
CHANGED = "Ordo's records changed since the preview. Check the preview again."
NOTHING = "There's nothing to import."


class PreviewIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str
    kind: Kind | None = None
    mapping: Mapping | None = None


def fits(mapping: Mapping, table: Table) -> Mapping:
    if len(mapping.columns) != len(table.headers):
        raise errors.invalid({"mapping": WRONG_COLUMNS})
    return mapping


def examples(table: Table) -> list[list[str]]:
    """Each column's first three values that aren't blank, cut to 60 characters, so the person
    can see what a column holds while mapping it."""
    found: list[list[str]] = [[] for _ in table.headers]
    for _, values in table.rows:
        for i, value in enumerate(values[: len(found)]):
            if value.strip() and len(found[i]) < 3:
                found[i].append(value.strip()[:60])
        if all(len(f) == 3 for f in found):
            break
    return found


# A plain def, as every route here: FastAPI runs it in a worker thread.
@router.post("/preview")
def preview(body: PreviewIn, company_id: CompanyId):
    """What would happen to each row. Reads the company's records in one read transaction, so
    from one moment; writes nothing."""
    table = parse.read_table(body.text)
    guess = formats.guess(table, body.mapping.kind if body.mapping else body.kind)
    mapping = fits(body.mapping, table) if body.mapping else guess.mapping
    answer = {
        "columns": table.headers,
        "examples": examples(table),
        "mapping": mapping.model_dump() if mapping else None,
        "settled": guess.settled,
        "known": formats.known(table),
        "model": settings.openrouter() is not None,
        "hints": guess.hints,
        "open": {},
        "counts": {"added": 0, "skipped": 0, "invalid": 0},
        "rows": [],
    }
    if mapping is None:
        return answer
    with db.read() as conn:
        found = rows.outcomes(conn, company_id, table, mapping)
    return answer | {
        "open": rows.open_values(table, mapping),
        "counts": rows.counts(found),
        "rows": [r.out() for r in found],
    }


class PlanIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str
    kind: Kind | None = None


@router.post("/plan")
def ask_the_model(body: PlanIn):
    """The model's mapping for a file the fixed rules don't know. Refused for a known one, so a
    Data Loader file or one with Ordo's own column names never goes, whatever kind is named."""
    table = parse.read_table(body.text)
    return {"mapping": plan.ask(table, body.kind).model_dump()}


class CommitIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str
    mapping: Mapping
    # How many rows the preview showed as added: the number on the button the person pressed.
    expected: int = Field(ge=0)


@router.post("/commit", status_code=201)
def commit(body: CommitIn, user: CurrentUser, company_id: CompanyId):
    """Read the text again with the accepted mapping, check every row by the areas' own rules,
    and add the rows to add in one write, or none. Rows from the browser are never read."""
    table = parse.read_table(body.text)
    mapping = fits(body.mapping, table)
    with db.write() as conn:
        found = rows.outcomes(conn, company_id, table, mapping)
        to_add = [r for r in found if r.outcome == "added"]
        if len(to_add) != body.expected:
            raise ApiError(409, "import_changed", CHANGED)
        if not to_add:
            raise ApiError(422, "import_nothing", NOTHING)
        added = save.save(conn, user, company_id, mapping.kind, to_add)
    return {"counts": rows.counts(found), "added": added}
