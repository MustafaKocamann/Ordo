"""Companies: the businesses that use Ordo, their members, and the company of each request.

Every record belongs to one company, and every route keeps to the company of the person asking
(docs/specs/companies.md).
"""

import re
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import (
    Column,
    Connection,
    ForeignKey,
    Integer,
    String,
    Table,
    Text,
    UniqueConstraint,
    delete,
    func,
    insert,
    select,
    update,
)

from ordo import auth, db, errors, rules, settings
from ordo.auth import CurrentUser, User, changed, created
from ordo.db import metadata, users

companies = Table(
    "companies",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String, nullable=False),
    Column("address", Text),
    Column("tax_office", String),
    Column("tax_number", String),
    Column("phone", String),
    Column("email", String),
    Column("website", String),
    # Set when the company's books are opened, so the opening at start never posts them twice.
    Column("books_opened_at", String),
    Column("created_at", String, nullable=False),
    Column("updated_at", String, nullable=False),
    Column("created_by", String, ForeignKey("users.id", ondelete="SET NULL")),
    Column("updated_by", String, ForeignKey("users.id", ondelete="SET NULL")),
)

# One row for each person, so one company per person. user_id is empty until they're claimed.
memberships = Table(
    "memberships",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("company_id", Integer, ForeignKey("companies.id"), nullable=False, index=True),
    Column("email_key", String, nullable=False),
    Column("user_id", String, ForeignKey("users.id", ondelete="SET NULL")),
    Column("created_at", String, nullable=False),
    Column("created_by", String, ForeignKey("users.id", ondelete="SET NULL")),
    UniqueConstraint("email_key", name="uq_memberships_email_key"),
    UniqueConstraint("user_id", name="uq_memberships_user_id"),
)


def company_column() -> Column:
    """The company a record belongs to."""
    return Column("company_id", Integer, ForeignKey(companies.c.id), nullable=False, index=True)


# --- Rules and messages

NO_COMPANY = "Set up your company to continue."
ALREADY_IN_ONE = "You already belong to a company."
MEMBER_TAKEN = "This person already belongs to a company"
NOT_YOURSELF = "You can't remove yourself."
NAME_TOO_LONG = "Use 100 characters or fewer"
TAX_NUMBER = "Enter 10 digits, or 11 for a sole trader"
NAME_LIMIT = 100
PROFILE = ("name", "address", "tax_office", "tax_number", "phone", "email", "website")


def email_key(email: str) -> str:
    """The form of an email a membership is found by, as the migration made it too."""
    return email.strip().lower()


class CompanyIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    name: errors.Text = None
    address: errors.Text = None
    tax_office: errors.Text = None
    tax_number: errors.Text = None
    phone: errors.Text = None
    email: errors.Text = None
    website: errors.Text = None

    @field_validator("name")
    @classmethod
    def _name(cls, v):
        v = errors.required(v, "Enter a name")
        if len(v) > NAME_LIMIT:
            raise ValueError(NAME_TOO_LONG)
        return v

    @field_validator("tax_number")
    @classmethod
    def _tax_number(cls, v):
        if v is None:
            return None
        digits = re.sub(r"\s", "", v)
        if not (digits.isascii() and digits.isdigit() and len(digits) in (10, 11)):
            raise ValueError(TAX_NUMBER)
        return digits

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return rules.phone(v)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        return rules.email(v)

    @field_validator("website")
    @classmethod
    def _website(cls, v):
        return rules.website(v)


class MemberIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    email: errors.Text = None

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        v = errors.required(v, "Enter an email address")
        # The local accounts' addresses end in .local, which email-validator refuses as a
        # special-use name; in local mode they're the only people who can sign in.
        if settings.is_local() and email_key(v) in {a.email for a in auth.LOCAL_ACCOUNTS}:
            return v
        return rules.email(v)


# --- The company of a request


def _claim(conn: Connection, user: User) -> int | None:
    """The person's company: their membership, or else one waiting for their email, now theirs."""
    found = conn.execute(
        select(memberships.c.company_id).where(memberships.c.user_id == user.id)
    ).scalar_one_or_none()
    if found is not None:
        return found
    waiting = conn.execute(
        select(memberships.c.id, memberships.c.company_id).where(
            memberships.c.email_key == email_key(user.email), memberships.c.user_id.is_(None)
        )
    ).first()
    if waiting is None:
        return None
    conn.execute(update(memberships).where(memberships.c.id == waiting.id).values(user_id=user.id))
    return waiting.company_id


def current_company(user: CurrentUser) -> int:
    """The id of the signed-in person's company, or 403 no_company.

    Looked up on every request, in a write so two first requests can't both claim a membership,
    and never kept: a removed member is refused at their next request.
    """
    with db.write() as conn:
        company_id = _claim(conn, user)
    if company_id is None:
        raise errors.ApiError(403, "no_company", NO_COMPANY)
    return company_id


CompanyId = Annotated[int, Depends(current_company)]


# --- Routes

router = APIRouter(prefix="/api/company")


def _profile(conn: Connection, company_id: int) -> dict:
    row = conn.execute(
        select(companies.c.id, *(companies.c[k] for k in PROFILE)).where(
            companies.c.id == company_id
        )
    ).one()
    return dict(row._mapping)


@router.get("")
def read_company(user: CurrentUser):
    # In a write, as the routes behind current_company: the gate's check claims a membership too.
    with db.write() as conn:
        company_id = _claim(conn, user)
        return {"company": None if company_id is None else _profile(conn, company_id)}


@router.post("", status_code=201)
def set_up_company(body: CompanyIn, user: CurrentUser):
    now = settings.now()
    with db.write() as conn:
        key = email_key(user.email)
        taken = select(memberships.c.id).where(memberships.c.email_key == key)
        if _claim(conn, user) is not None or conn.execute(taken).first():
            raise errors.ApiError(409, "conflict", ALREADY_IN_ONE)
        # Opened as it's made: there's nothing to post, and the opening at start then skips it.
        company_id = conn.execute(
            insert(companies)
            .values(**body.model_dump(), books_opened_at=now.isoformat(), **created(user, now))
            .returning(companies.c.id)
        ).scalar_one()
        conn.execute(
            insert(memberships).values(
                company_id=company_id,
                email_key=key,
                user_id=user.id,
                created_at=now.isoformat(),
                created_by=user.id,
            )
        )
        return _profile(conn, company_id)


@router.put("")
def update_company(body: CompanyIn, user: CurrentUser, company_id: CompanyId):
    with db.write() as conn:
        conn.execute(
            update(companies)
            .where(companies.c.id == company_id)
            .values(**body.model_dump(), **changed(user, settings.now()))
        )
        return _profile(conn, company_id)


def _members(conn: Connection, user: User, company_id: int, member_id: int | None = None):
    q = (
        select(
            memberships.c.id,
            func.coalesce(users.c.email, memberships.c.email_key).label("email"),
            users.c.name,
            memberships.c.user_id,
        )
        .select_from(memberships.outerjoin(users, users.c.id == memberships.c.user_id))
        .where(memberships.c.company_id == company_id)
        .order_by(memberships.c.id)
    )
    if member_id is not None:
        q = q.where(memberships.c.id == member_id)
    return [
        {
            "id": r.id,
            "email": r.email,
            "name": r.name,
            "joined": r.user_id is not None,
            "is_you": r.user_id == user.id,
        }
        for r in conn.execute(q)
    ]


@router.get("/members")
def list_members(user: CurrentUser, company_id: CompanyId):
    with db.read() as conn:
        return _members(conn, user, company_id)


@router.post("/members", status_code=201)
def add_member(body: MemberIn, user: CurrentUser, company_id: CompanyId):
    key = email_key(errors.validated(body.email))
    with db.write() as conn:
        if conn.execute(select(memberships.c.id).where(memberships.c.email_key == key)).first():
            raise errors.conflict("email", MEMBER_TAKEN)
        member_id = conn.execute(
            insert(memberships)
            .values(
                company_id=company_id,
                email_key=key,
                created_at=settings.now().isoformat(),
                created_by=user.id,
            )
            .returning(memberships.c.id)
        ).scalar_one()
        return _members(conn, user, company_id, member_id)[0]


@router.delete("/members/{member_id}", status_code=204)
def remove_member(member_id: int, user: CurrentUser, company_id: CompanyId):
    with db.write() as conn:
        found = _members(conn, user, company_id, member_id)
        if not found:
            raise errors.not_found("member")
        if found[0]["is_you"]:
            raise errors.ApiError(422, "own_membership", NOT_YOURSELF)
        conn.execute(delete(memberships).where(memberships.c.id == member_id))
    return Response(status_code=204)
