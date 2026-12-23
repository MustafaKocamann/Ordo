"""What quotes and invoices share: their lines, dates, customer, numbers, totals and statuses."""

import re
from datetime import date, timedelta

from pydantic import BaseModel, ConfigDict, ValidationInfo, field_validator
from sqlalchemy import BigInteger, Connection, Table, cast, func, insert, select, update

from ordo import errors, settings
from ordo.auth import User, changed, created
from ordo.crm.deals import MAX_VALUE_CENTS, money_cents
from ordo.crm.tables import author_name, contacts, organizations, products
from ordo.errors import ApiError, Text, required, validated

MAX_QUANTITY = 1_000_000
# A copy, a new invoice from a quote: valid for, or due in, this many days.
TERM_DAYS = 30

NOT_AT_ORG = "This contact isn't at this organization"
LOCKED = "Only a draft can be changed. Copy it to a new draft to make changes."
SEND_DRAFTS_ONLY = "Only a draft can be marked as sent."
TOTAL_TOO_BIG = "The total can be at most $100 billion"
QUANTITY = "Enter a whole number from 1 to 1,000,000"


def iso_date(v: str | None, message: str) -> str:
    """A real calendar day, written YYYY-MM-DD."""
    if v is None or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        raise ValueError(message)
    try:
        date.fromisoformat(v)
    except ValueError:
        raise ValueError(message) from None
    return v


def not_before(v: str, info: ValidationInfo, start_field: str, message: str) -> str:
    """v, unless it's before the date in start_field (when that one is valid)."""
    start = info.data.get(start_field)
    if start is not None and v < start:
        raise ValueError(message)
    return v


def in_days(days: int) -> str:
    return (settings.today() + timedelta(days=days)).isoformat()


class LineIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    product_id: int | None = None
    description: Text = None
    quantity: int | None = None
    unit_price_cents: int | None = None

    @field_validator("description")
    @classmethod
    def _description(cls, v):
        return required(v, "Enter a description")

    @field_validator("quantity", mode="before")
    @classmethod
    def _quantity(cls, v):
        if isinstance(v, bool) or not isinstance(v, int) or not 1 <= v <= MAX_QUANTITY:
            raise ValueError(QUANTITY)
        return v

    @field_validator("unit_price_cents", mode="before")
    @classmethod
    def _price(cls, v):
        if v is None or v == "":
            raise ValueError("Enter a unit price")
        return money_cents(v)


class DocumentIn(BaseModel):
    """A quote or an invoice as it's saved. Each adds its own closing date after issue_date."""

    model_config = ConfigDict(validate_default=True)

    organization_id: int | None = None
    contact_id: int | None = None
    issue_date: Text = None
    notes: Text = None
    lines: list[LineIn] | None = None

    @field_validator("organization_id")
    @classmethod
    def _org(cls, v):
        return required(v, "Choose an organization")

    @field_validator("issue_date")
    @classmethod
    def _issue(cls, v):
        return iso_date(v, "Choose a date")

    @field_validator("lines")
    @classmethod
    def _lines(cls, v):
        if not v:
            raise ValueError("Add at least one line")
        total = sum(validated(line.quantity) * validated(line.unit_price_cents) for line in v)
        if total > MAX_VALUE_CENTS:
            raise ValueError(TOTAL_TOO_BIG)
        return v

    def header(self) -> dict:
        """The document's own columns, without its lines."""
        return self.model_dump(exclude={"lines"})

    def line_rows(self) -> list[dict]:
        return [line.model_dump() for line in validated(self.lines)]


class Kind:
    """One kind of document: its table, its lines' table and the column linking them."""

    def __init__(self, table: Table, lines: Table, what: str):
        self.table, self.lines, self.what = table, lines, what
        self.parent = lines.c[f"{what}_id"]

    def total(self):
        """The document's total in cents, as a column."""
        amount = self.lines.c.quantity * self.lines.c.unit_price_cents
        # Postgres sums a 64-bit integer as numeric; cast it back so it reaches the browser as a number.
        return (
            select(func.coalesce(cast(func.sum(amount), BigInteger), 0))
            .where(self.parent == self.table.c.id)
            .scalar_subquery()
            .label("total_cents")
        )

    def select(self, company_id: int, *more):
        """The company's documents with their customer's names and total. The joins keep to the
        company too."""
        t = self.table
        own_org = (t.c.organization_id == organizations.c.id) & (
            organizations.c.company_id == company_id
        )
        own_contact = (t.c.contact_id == contacts.c.id) & (contacts.c.company_id == company_id)
        return (
            select(
                t,
                author_name(t),
                organizations.c.name.label("organization_name"),
                contacts.c.name.label("contact_name"),
                self.total(),
                *more,
            )
            .select_from(t.outerjoin(organizations, own_org).outerjoin(contacts, own_contact))
            .where(t.c.company_id == company_id)
        )

    def own(self, company_id: int, doc_id: int):
        return (self.table.c.company_id == company_id) & (self.table.c.id == doc_id)

    # The lines are read and written only for a document already found in the company.

    def read_lines(self, conn: Connection, doc_id: int) -> list[dict]:
        rows = conn.execute(
            select(
                self.lines.c.product_id,
                self.lines.c.description,
                self.lines.c.quantity,
                self.lines.c.unit_price_cents,
            )
            .where(self.parent == doc_id)
            .order_by(self.lines.c.position)
        )
        return [{**r._mapping, "amount_cents": r.quantity * r.unit_price_cents} for r in rows]

    def write_lines(self, conn: Connection, doc_id: int, lines: list[dict]) -> None:
        conn.execute(self.lines.delete().where(self.parent == doc_id))
        conn.execute(
            insert(self.lines),
            [
                {
                    self.parent.name: doc_id,
                    "position": i,
                    "product_id": line["product_id"],
                    "description": line["description"],
                    "quantity": line["quantity"],
                    "unit_price_cents": line["unit_price_cents"],
                }
                for i, line in enumerate(lines)
            ],
        )

    def insert(
        self, conn: Connection, user: User, company_id: int, header: dict, lines: list[dict]
    ) -> int:
        """A new draft with the company's next number."""
        last = select(func.max(self.table.c.number)).where(self.table.c.company_id == company_id)
        number = (conn.execute(last).scalar() or 0) + 1
        new_id = conn.execute(
            insert(self.table)
            .values(
                **header,
                company_id=company_id,
                number=number,
                status="draft",
                **created(user, settings.now()),
            )
            .returning(self.table.c.id)
        ).scalar_one()
        self.write_lines(conn, new_id, lines)
        return new_id

    def save(
        self, conn: Connection, user: User, company_id: int, doc_id: int, body: DocumentIn
    ) -> None:
        conn.execute(
            update(self.table)
            .where(self.own(company_id, doc_id))
            .values(**body.header(), **changed(user, settings.now()))
        )
        self.write_lines(conn, doc_id, body.line_rows())

    def set_status(
        self, conn: Connection, user: User, company_id: int, doc_id: int, **values
    ) -> None:
        conn.execute(
            update(self.table)
            .where(self.own(company_id, doc_id))
            .values(**values, **changed(user, settings.now()))
        )

    def delete(self, conn: Connection, company_id: int, doc_id: int) -> None:
        conn.execute(self.lines.delete().where(self.parent == doc_id))
        conn.execute(self.table.delete().where(self.own(company_id, doc_id)))


def check_links(
    conn: Connection, company_id: int, body: DocumentIn, old: dict | None = None
) -> None:
    """The organization, the contact at it, and every line's product must exist in the company:
    another company's is refused as a missing one is.

    On a save (old given), the contact must be at the organization only if either link changed,
    as a deal's main contact (records.md, Decisions): a contact who moved since stays allowed.
    """
    same_links = old is not None and (old["organization_id"], old["contact_id"]) == (
        body.organization_id,
        body.contact_id,
    )
    if not conn.execute(
        select(organizations.c.id).where(
            organizations.c.company_id == company_id, organizations.c.id == body.organization_id
        )
    ).first():
        raise errors.invalid(
            {"organization_id": "This organization doesn't exist. It may have been deleted."}
        )
    if body.contact_id is not None:
        contact_org = conn.execute(
            select(contacts.c.organization_id).where(
                contacts.c.company_id == company_id, contacts.c.id == body.contact_id
            )
        ).first()
        if contact_org is None:
            raise errors.invalid(
                {"contact_id": "This contact doesn't exist. It may have been deleted."}
            )
        if contact_org[0] != body.organization_id and not same_links:
            raise errors.invalid({"contact_id": NOT_AT_ORG})
    wanted = {line.product_id for line in validated(body.lines) if line.product_id is not None}
    own = select(products.c.id).where(
        products.c.company_id == company_id, products.c.id.in_(wanted)
    )
    found = set(conn.execute(own).scalars())
    if wanted - found:
        raise errors.invalid({"lines": "This product doesn't exist. It may have been deleted."})


def require_status(doc: dict, allowed: set[str], message: str) -> None:
    """Refuse a change from any status not in allowed (the shown status: expired, overdue)."""
    if doc["status"] not in allowed:
        raise ApiError(409, "wrong_status", message)
