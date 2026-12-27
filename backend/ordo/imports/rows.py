"""What would happen to each row of an import: checked by the areas' own models, linked by name,
and skipped as a duplicate, in one company. The preview and the commit both call outcomes(), so
what the person accepts is what's saved."""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, ValidationError
from sqlalchemy import Connection, select

from ordo.crm.contacts import ContactIn
from ordo.crm.deals import DEFAULT_PROBABILITY, DealIn
from ordo.crm.organizations import OrganizationIn, name_key
from ordo.crm.products import ProductIn
from ordo.crm.tables import contacts, deals, organizations, products
from ordo.errors import field_message
from ordo.imports import formats, parse
from ordo.imports.formats import Kind, Mapping, ValueField
from ordo.imports.parse import Table

TOO_MANY_VALUES = "This row has more values than there are columns"
IMPORT_ORGANIZATIONS_FIRST = "Organization not found. Import the organizations first."
ADDED_WITHOUT_ORGANIZATION = "Organization not found, added without one"

Outcome = Literal["added", "skipped", "invalid"]

# A model's field, as the import names it.
_FIELD = {
    "organization_id": "organization",
    "value_cents": "value",
    "unit_price_cents": "unit_price",
}
_AMOUNT = {"value_cents": "value", "unit_price_cents": "unit_price"}
# Kept for the insert, not shown.
_HIDDEN = {"contact_id", "archived"}


@dataclass
class Row:
    line: int
    outcome: Outcome
    values: dict[str, Any]
    problem: dict[str, str | None] | None = None
    same_as: int | None = None
    note: str | None = None
    # The columns to insert, for a row to add.
    insert: dict[str, Any] | None = None

    def out(self) -> dict:
        return {
            "line": self.line,
            "outcome": self.outcome,
            "values": self.values,
            "problem": self.problem,
            "same_as": self.same_as,
            "note": self.note,
        }


@dataclass
class Company:
    """What the rows are checked against: the company's organizations by name, and the keys of
    the records already there, as each kind compares them."""

    organizations: dict[str, tuple[int, str]]
    keys: set[tuple]
    seen: dict[tuple, int] = field(default_factory=dict)


@dataclass
class Draft:
    """One row as the area's form would send it, before its model checks it."""

    body: dict[str, Any]
    shown: dict[str, Any]
    note: str | None = None
    problem: dict[str, str | None] | None = None


# Reading one row


def _texts(mapping: Mapping, values: list[str]) -> dict[str, str]:
    """Each mapped field's text, trimmed; a blank one is left out."""
    texts = {}
    for i, f in enumerate(mapping.columns):
        if f is not None and i < len(values) and values[i].strip():
            texts[f] = values[i].strip()
    return texts


def resolve(mapping: Mapping, which: ValueField, text: str | None) -> str | None:
    """A stage or status: Ordo's own or Salesforce's name, else the person's or the model's choice,
    else the text as it is, which the area's model refuses."""
    if text is None:
        return None
    known = formats.known_value(which, text)
    if known:
        return known
    chosen = {formats.header_key(k): v for k, v in mapping.values.get(which, {}).items()}
    return chosen.get(formats.header_key(text), text)


def _organization(company: Company, text: str | None) -> tuple[int, str] | None:
    return company.organizations.get(name_key(text)) if text else None


def _draft_organization(t: dict[str, str], _: Mapping, __: Company) -> Draft:
    body = {f: t.get(f) for f in ("name", "website", "industry", "notes")}
    return Draft(body, dict(body))


def _draft_contact(t: dict[str, str], mapping: Mapping, company: Company) -> Draft:
    parts = (t.get("first_name"), t.get("last_name"))
    org = _organization(company, t.get("organization"))
    body = {
        "name": t.get("name") or " ".join(p for p in parts if p) or None,
        "email": t.get("email"),
        "phone": t.get("phone") or t.get("mobile_phone"),
        "job_title": t.get("job_title"),
        "organization_id": org[0] if org else None,
        "status": resolve(mapping, "status", t.get("status")) or "lead",
    }
    note = ADDED_WITHOUT_ORGANIZATION if t.get("organization") and not org else None
    return Draft(body, {**body, "organization": org[1] if org else None}, note)


def _draft_deal(t: dict[str, str], mapping: Mapping, company: Company) -> Draft:
    org = _organization(company, t.get("organization"))
    stage = resolve(mapping, "stage", t.get("stage"))
    probability = t.get("probability")
    body = {
        "name": t.get("name"),
        "organization_id": org[0] if org else None,
        "contact_id": None,
        "stage": stage,
        "value_cents": parse.amount(t.get("value", ""), mapping.amounts),
        "probability": (
            parse.whole(probability) if probability else DEFAULT_PROBABILITY.get(stage or "")
        ),
        "close_date": parse.date(t.get("close_date", ""), mapping.dates),
    }
    problem = None
    if t.get("organization") and not org:
        problem = {"field": "organization", "message": IMPORT_ORGANIZATIONS_FIRST}
    return Draft(body, {**body, "organization": org[1] if org else None}, problem=problem)


def _draft_product(t: dict[str, str], mapping: Mapping, _: Company) -> Draft:
    body = {
        "name": t.get("name"),
        "description": t.get("description"),
        "unit_price_cents": parse.amount(t.get("unit_price", ""), mapping.amounts),
        "archived": False,
    }
    return Draft(body, dict(body))


def _shown(values: dict[str, Any]) -> dict[str, Any]:
    """The values for the screen, by the import's names; the organization by its id and its name."""
    return {_AMOUNT.get(k, k): v for k, v in values.items() if k not in _HIDDEN}


# Each kind's model, its draft, the columns it inserts, and its duplicate keys


def _org_columns(m: BaseModel) -> dict:
    return {**m.model_dump(), "name_key": name_key(m.model_dump()["name"])}


def _contact_columns(m: BaseModel) -> dict:
    email = m.model_dump()["email"]
    return {**m.model_dump(), "email_key": email.lower() if email else None}


def _product_columns(m: BaseModel) -> dict:
    assert isinstance(m, ProductIn)
    return m.columns()


# Each kind's keys for one row: the ones it's looked up by, then the ones it's remembered by for
# the rows below.
Keys = tuple[list[tuple], list[tuple]]


def _name_keys(v: dict) -> Keys:
    keys = [("name", name_key(v["name"]))]
    return keys, keys


def _contact_keys(v: dict) -> Keys:
    """By email; a contact with no email by its name at its organization. A contact with an email
    is remembered by its name too, so a later row without one matches it, but a namesake with
    another email is another person."""
    name = ("name", name_key(v["name"]), v["organization_id"])
    if not v["email"]:
        return [name], [name]
    email = ("email", v["email"].lower())
    return [email], [email, name]


def _deal_keys(v: dict) -> Keys:
    keys = [("name", name_key(v["name"]), v["organization_id"])]
    return keys, keys


@dataclass(frozen=True)
class Area:
    model: type[BaseModel]
    draft: Callable[[dict[str, str], Mapping, Company], Draft]
    columns: Callable[[BaseModel], dict]
    keys: Callable[[dict], Keys]


AREAS: dict[Kind, Area] = {
    "organizations": Area(OrganizationIn, _draft_organization, _org_columns, _name_keys),
    "contacts": Area(ContactIn, _draft_contact, _contact_columns, _contact_keys),
    "deals": Area(DealIn, _draft_deal, lambda m: m.model_dump(), _deal_keys),
    "products": Area(ProductIn, _draft_product, _product_columns, _name_keys),
}


def _existing_keys(conn: Connection, company_id: int, kind: Kind) -> set[tuple]:
    if kind in ("organizations", "products"):
        table = organizations if kind == "organizations" else products
        q = select(table.c.name_key).where(table.c.company_id == company_id)
        return {("name", key) for key in conn.execute(q).scalars()}
    table = contacts if kind == "contacts" else deals
    q = select(table.c.name, table.c.organization_id).where(table.c.company_id == company_id)
    keys: set[tuple] = {("name", name_key(name), org) for name, org in conn.execute(q)}
    if kind == "contacts":
        q = select(contacts.c.email_key).where(
            contacts.c.company_id == company_id, contacts.c.email_key.is_not(None)
        )
        keys |= {("email", key) for key in conn.execute(q).scalars()}
    return keys


def read_company(conn: Connection, company_id: int, kind: Kind) -> Company:
    q = select(organizations.c.id, organizations.c.name, organizations.c.name_key).where(
        organizations.c.company_id == company_id
    )
    orgs = {key: (org_id, name) for org_id, name, key in conn.execute(q)}
    return Company(orgs, _existing_keys(conn, company_id, kind))


# One row's outcome


def _check(model: type[BaseModel], body: dict) -> tuple[BaseModel | None, dict | None]:
    try:
        return model(**body), None
    except ValidationError as error:
        first = error.errors()[0]
        name = str(first["loc"][0]) if first["loc"] else None
        return None, {"field": _FIELD.get(name or "", name), "message": field_message(first)}


def _row(line: int, values: list[str], width: int, mapping: Mapping, company: Company) -> Row:
    area = AREAS[mapping.kind]
    draft = area.draft(_texts(mapping, values), mapping, company)
    if any(v.strip() for v in values[width:]):
        draft.problem = {"field": None, "message": TOO_MANY_VALUES}
    checked, problem = _check(area.model, draft.body)
    if draft.problem and (problem is None or problem["field"] == "organization"):
        problem = draft.problem
    if checked is None or problem:
        return Row(line, "invalid", _shown(draft.shown), problem=problem)
    shown = _shown({**checked.model_dump(), "organization": draft.shown.get("organization")})
    if mapping.kind not in ("contacts", "deals"):
        shown.pop("organization")
    found_by, remembered_by = area.keys(checked.model_dump())
    if any(k in company.keys for k in found_by):
        return Row(line, "skipped", shown)
    earlier = next((company.seen[k] for k in found_by if k in company.seen), None)
    if earlier is not None:
        return Row(line, "skipped", shown, same_as=earlier)
    for k in remembered_by:
        company.seen.setdefault(k, line)
    return Row(line, "added", shown, note=draft.note, insert=area.columns(checked))


def outcomes(conn: Connection, company_id: int, table: Table, mapping: Mapping) -> list[Row]:
    company = read_company(conn, company_id, mapping.kind)
    width = len(table.headers)
    return [_row(line, values, width, mapping, company) for line, values in table.rows]


def counts(found: list[Row]) -> dict[str, int]:
    return {o: sum(r.outcome == o for r in found) for o in ("added", "skipped", "invalid")}


def open_values(table: Table, mapping: Mapping) -> dict[str, list[str]]:
    """The stages or statuses in the file with no Ordo one yet, in the file's order."""
    which = formats.VALUE_FIELD.get(mapping.kind)
    column = mapping.column_of(which) if which else None
    if which is None or column is None:
        return {}
    targets = formats.VALUE_TARGETS[which]
    found: dict[str, str] = {}
    for _, values in table.rows:
        text = values[column].strip() if column < len(values) else ""
        if text and resolve(mapping, which, text) not in targets:
            found.setdefault(formats.header_key(text), text)
    return {which: list(found.values())[: formats.MAX_VALUES]} if found else {}
