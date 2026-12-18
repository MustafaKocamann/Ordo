"""Contacts: models, rules, queries and routes."""

import re

from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import Connection, func, insert, select, update

from ordo import db, errors, settings
from ordo.auth import CurrentUser, changed, created
from ordo.crm.deals import is_late
from ordo.crm.tables import (
    activities,
    author_name,
    billing_documents,
    contacts,
    deals,
    organizations,
)
from ordo.errors import Text, required

router = APIRouter(prefix="/contacts")

STATUSES = ("lead", "qualified", "customer")
PHONE = re.compile(r"^[0-9 +\-()]+$")
EMAIL_TAKEN = "Another contact already uses this email"


class ContactIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    name: Text = None
    email: Text = None
    phone: Text = None
    job_title: Text = None
    organization_id: int | None = None
    status: Text = "lead"

    @field_validator("name")
    @classmethod
    def _name(cls, v):
        return required(v, "Enter a name")

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        if v is None:
            return None
        try:
            validate_email(v, check_deliverability=False)
        except EmailNotValidError:
            raise ValueError("Enter a valid email address") from None
        return v

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        if v is not None and not (PHONE.match(v) and any(ch.isdigit() for ch in v)):
            raise ValueError("Use only digits, spaces and + - ( )")
        return v

    @field_validator("status")
    @classmethod
    def _status(cls, v):
        if v not in STATUSES:
            raise ValueError("Choose a status")
        return v


def organization_exists(
    conn: Connection, org_id: int | None, field: str = "organization_id"
) -> None:
    if (
        org_id is not None
        and not conn.execute(select(organizations.c.id).where(organizations.c.id == org_id)).first()
    ):
        raise errors.invalid({field: "This organization doesn't exist. It may have been deleted."})


def _check(conn: Connection, body: ContactIn, own_id: int | None = None) -> None:
    organization_exists(conn, body.organization_id)
    if body.email:
        q = select(contacts.c.id).where(contacts.c.email_key == body.email.lower())
        if own_id is not None:
            q = q.where(contacts.c.id != own_id)
        if conn.execute(q).first():
            raise errors.conflict("email", EMAIL_TAKEN)


def _values(body: ContactIn) -> dict:
    return {**body.model_dump(), "email_key": body.email.lower() if body.email else None}


def _get(conn: Connection, contact_id: int) -> dict:
    row = conn.execute(
        select(contacts, author_name(contacts), organizations.c.name.label("organization_name"))
        .select_from(
            contacts.outerjoin(organizations, contacts.c.organization_id == organizations.c.id)
        )
        .where(contacts.c.id == contact_id)
    ).first()
    if row is None:
        raise errors.not_found("contact")
    out = dict(row._mapping)
    out.pop("email_key")
    return out


@router.get("")
def list_contacts():
    q = (
        select(
            contacts.c.id,
            contacts.c.name,
            contacts.c.email,
            contacts.c.phone,
            contacts.c.job_title,
            contacts.c.status,
            contacts.c.organization_id,
            organizations.c.name.label("organization_name"),
        )
        .select_from(
            contacts.outerjoin(organizations, contacts.c.organization_id == organizations.c.id)
        )
        .order_by(func.lower(contacts.c.name))
    )
    with db.engine().connect() as conn:
        return [dict(r._mapping) for r in conn.execute(q)]


@router.post("", status_code=201)
def create_contact(body: ContactIn, user: CurrentUser):
    with db.write() as conn:
        _check(conn, body)
        new_id = conn.execute(
            insert(contacts)
            .values(**_values(body), **created(user, settings.now()))
            .returning(contacts.c.id)
        ).scalar_one()
        return _get(conn, new_id)


@router.get("/{contact_id}")
def read_contact(contact_id: int):
    with db.engine().connect() as conn:
        out = _get(conn, contact_id)
        rows = conn.execute(
            select(deals.c.id, deals.c.name, deals.c.stage, deals.c.value_cents, deals.c.close_date)
            .where(deals.c.contact_id == contact_id)
            .order_by(deals.c.close_date)
        )
        out["deals"] = [{**r._mapping, "is_late": is_late(r.stage, r.close_date)} for r in rows]
        return out


@router.put("/{contact_id}")
def update_contact(contact_id: int, body: ContactIn, user: CurrentUser):
    with db.write() as conn:
        _get(conn, contact_id)
        _check(conn, body, own_id=contact_id)
        conn.execute(
            update(contacts)
            .where(contacts.c.id == contact_id)
            .values(**_values(body), **changed(user, settings.now()))
        )
        return _get(conn, contact_id)


@router.get("/{contact_id}/delete-impact")
def contact_delete_impact(contact_id: int):
    with db.engine().connect() as conn:
        _get(conn, contact_id)
        n_deals = conn.execute(
            select(func.count()).where(deals.c.contact_id == contact_id)
        ).scalar_one()
        linked = activities.c.contact_id == contact_id
        n_acts = conn.execute(select(func.count()).where(linked)).scalar_one()
        on_deals = conn.execute(
            select(func.count()).where(linked, activities.c.deal_id.is_not(None))
        ).scalar_one()
        n_documents = sum(
            conn.execute(select(func.count()).where(t.c.contact_id == contact_id)).scalar_one()
            for t in billing_documents()
        )
        return {
            "deals": n_deals,
            "documents": n_documents,
            "activities": n_acts,
            "activities_on_deals": on_deals,
            "activities_dashboard_only": n_acts - on_deals,
        }


@router.delete("/{contact_id}", status_code=204)
def delete_contact(contact_id: int, user: CurrentUser):
    """Deals, quotes and invoices stay with no contact; activities stay, marked contact_deleted."""
    with db.write() as conn:
        _get(conn, contact_id)
        unlinked = changed(user, settings.now())
        conn.execute(
            update(deals)
            .where(deals.c.contact_id == contact_id)
            .values(contact_id=None, **unlinked)
        )
        conn.execute(
            update(activities)
            .where(activities.c.contact_id == contact_id)
            .values(contact_id=None, contact_deleted=1, **unlinked)
        )
        for document in billing_documents():
            conn.execute(
                update(document)
                .where(document.c.contact_id == contact_id)
                .values(contact_id=None, **unlinked)
            )
        conn.execute(contacts.delete().where(contacts.c.id == contact_id))
    return Response(status_code=204)
