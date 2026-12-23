"""Bills: what suppliers bill us, their categories, payment and routes."""

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, ValidationInfo, field_validator
from sqlalchemy import Connection, insert, select, update

from ordo import db, errors, settings
from ordo.accounting import journal
from ordo.auth import CurrentUser, User, changed, created
from ordo.billing.documents import iso_date, not_before
from ordo.billing.tables import bills
from ordo.companies import CompanyId
from ordo.crm.deals import money_cents
from ordo.crm.organizations import name_key
from ordo.crm.tables import author_name
from ordo.errors import ApiError, Text, required, validated

router = APIRouter(prefix="/bills")

CATEGORIES = [
    "inventory",
    "raw_materials",
    "shipping",
    "utilities",
    "rent",
    "software",
    "equipment",
    "professional_services",
    "office_supplies",
    "other",
]
NUMBER_TAKEN = "This supplier already has a bill with this number"
ALREADY_PAID = "This bill is already paid."
NOT_PAID = "This bill isn't paid yet."


class BillIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    number: Text = None
    supplier: Text = None
    category: Text = None
    amount_cents: int | None = None
    bill_date: Text = None
    due_date: Text = None
    notes: Text = None

    @field_validator("number")
    @classmethod
    def _number(cls, v):
        return required(v, "Enter the bill number")

    @field_validator("supplier")
    @classmethod
    def _supplier(cls, v):
        return required(v, "Enter the supplier")

    @field_validator("category")
    @classmethod
    def _category(cls, v):
        if v not in CATEGORIES:
            raise ValueError("Choose a category")
        return v

    @field_validator("amount_cents", mode="before")
    @classmethod
    def _amount(cls, v):
        if v is None or v == "":
            raise ValueError("Enter an amount")
        return money_cents(v)

    @field_validator("bill_date")
    @classmethod
    def _bill_date(cls, v):
        return iso_date(v, "Choose a date")

    @field_validator("due_date")
    @classmethod
    def _due(cls, v, info: ValidationInfo):
        v = iso_date(v, "Choose a due date")
        return not_before(v, info, "bill_date", "Choose a due date on or after the bill's date")

    def number_key(self) -> str:
        """The same number from the same supplier, ignoring capitals and extra spaces."""
        return f"{name_key(validated(self.supplier))}\n{name_key(validated(self.number))}"


def shown_status(paid_on: str | None, due_date: str) -> str:
    """Paid, overdue (unpaid, due before today) or unpaid; worked out from today, never stored."""
    if paid_on:
        return "paid"
    return "overdue" if due_date < settings.today().isoformat() else "unpaid"


def _out(row) -> dict:
    out = dict(row._mapping)
    out.pop("number_key", None)
    out.pop("company_id", None)
    out["status"] = shown_status(out["paid_on"], out["due_date"])
    return out


def _own(company_id: int, bill_id: int):
    return (bills.c.company_id == company_id) & (bills.c.id == bill_id)


def _get(conn: Connection, company_id: int, bill_id: int) -> dict:
    row = conn.execute(select(bills, author_name(bills)).where(_own(company_id, bill_id))).first()
    if row is None:
        raise errors.not_found("bill")
    return _out(row)


def _for_books(bill: dict, company_id: int) -> dict:
    """The bill as the journal takes it: the response leaves the company out."""
    return {**bill, "company_id": company_id}


def _check_number(
    conn: Connection, company_id: int, body: BillIn, own_id: int | None = None
) -> None:
    q = select(bills.c.id).where(
        bills.c.company_id == company_id, bills.c.number_key == body.number_key()
    )
    if own_id is not None:
        q = q.where(bills.c.id != own_id)
    if conn.execute(q).first():
        raise errors.conflict("number", NUMBER_TAKEN)


@router.get("")
def list_bills(company_id: CompanyId):
    q = select(bills).where(bills.c.company_id == company_id).order_by(bills.c.due_date)
    with db.engine().connect() as conn:
        return [_out(r) for r in conn.execute(q)]


@router.post("", status_code=201)
def create_bill(body: BillIn, user: CurrentUser, company_id: CompanyId):
    with db.write() as conn:
        _check_number(conn, company_id, body)
        new_id = conn.execute(
            insert(bills)
            .values(
                **body.model_dump(),
                company_id=company_id,
                number_key=body.number_key(),
                **created(user, settings.now()),
            )
            .returning(bills.c.id)
        ).scalar_one()
        bill = _get(conn, company_id, new_id)
        journal.bill_added(conn, _for_books(bill, company_id), user.id)
        return bill


@router.get("/{bill_id}")
def read_bill(bill_id: int, company_id: CompanyId):
    with db.engine().connect() as conn:
        return _get(conn, company_id, bill_id)


@router.put("/{bill_id}")
def update_bill(bill_id: int, body: BillIn, user: CurrentUser, company_id: CompanyId):
    with db.write() as conn:
        old = _get(conn, company_id, bill_id)
        _check_number(conn, company_id, body, own_id=bill_id)
        conn.execute(
            update(bills)
            .where(_own(company_id, bill_id))
            .values(
                **body.model_dump(), number_key=body.number_key(), **changed(user, settings.now())
            )
        )
        bill = _get(conn, company_id, bill_id)
        journal.bill_changed(
            conn, _for_books(old, company_id), _for_books(bill, company_id), user.id
        )
        return bill


def _set_paid(company_id: int, bill_id: int, user: User, paid: bool) -> dict:
    with db.write() as conn:
        bill = _get(conn, company_id, bill_id)
        if paid and bill["paid_on"]:
            raise ApiError(409, "wrong_status", ALREADY_PAID)
        if not paid and not bill["paid_on"]:
            raise ApiError(409, "wrong_status", NOT_PAID)
        paid_on = settings.today().isoformat() if paid else None
        conn.execute(
            update(bills)
            .where(_own(company_id, bill_id))
            .values(paid_on=paid_on, **changed(user, settings.now()))
        )
        bill = _get(conn, company_id, bill_id)
        entry = journal.bill_paid if paid else journal.bill_unpaid
        entry(conn, _for_books(bill, company_id), user.id)
        return bill


@router.post("/{bill_id}/pay")
def pay_bill(bill_id: int, user: CurrentUser, company_id: CompanyId):
    return _set_paid(company_id, bill_id, user, paid=True)


@router.post("/{bill_id}/unpay")
def unpay_bill(bill_id: int, user: CurrentUser, company_id: CompanyId):
    return _set_paid(company_id, bill_id, user, paid=False)


@router.delete("/{bill_id}", status_code=204)
def delete_bill(bill_id: int, user: CurrentUser, company_id: CompanyId):
    with db.write() as conn:
        bill = _get(conn, company_id, bill_id)
        conn.execute(bills.delete().where(_own(company_id, bill_id)))
        journal.bill_deleted(conn, _for_books(bill, company_id), user.id)
    return Response(status_code=204)
