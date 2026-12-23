"""Contacts: models, rules, queries and routes."""

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import Connection, func, insert, select, update

from ordo import db, errors, rules, settings
from ordo.auth import CurrentUser, changed, created
from ordo.companies import CompanyId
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
        return rules.email(v)

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return rules.phone(v)

    @field_validator("status")
    @classmethod
    def _status(cls, v):
        if v not in STATUSES:
            raise ValueError("Choose a status")
        return v


def _organization_exists(conn: Connection, company_id: int, org_id: int | None) -> None:
    """Another company's organization is refused as a missing one is."""
    found = select(organizations.c.id).where(
        organizations.c.company_id == company_id, organizations.c.id == org_id
    )
    if org_id is not None and not conn.execute(found).first():
        raise errors.invalid(
            {"organization_id": "This organization doesn't exist. It may have been deleted."}
        )


def _check(conn: Connection, company_id: int, body: ContactIn, own_id: int | None = None) -> None:
    _organization_exists(conn, company_id, body.organization_id)
    if body.email:
        q = select(contacts.c.id).where(
            contacts.c.company_id == company_id, contacts.c.email_key == body.email.lower()
        )
        if own_id is not None:
            q = q.where(contacts.c.id != own_id)
        if conn.execute(q).first():
            raise errors.conflict("email", EMAIL_TAKEN)


def _values(body: ContactIn) -> dict:
    return {**body.model_dump(), "email_key": body.email.lower() if body.email else None}


def _with_organization():
    """Contacts joined to their organization, which is always in the contact's company."""
    return contacts.outerjoin(
        organizations,
        (contacts.c.organization_id == organizations.c.id)
        & (organizations.c.company_id == contacts.c.company_id),
    )


def _get(conn: Connection, company_id: int, contact_id: int) -> dict:
    row = conn.execute(
        select(contacts, author_name(contacts), organizations.c.name.label("organization_name"))
        .select_from(_with_organization())
        .where(contacts.c.company_id == company_id, contacts.c.id == contact_id)
    ).first()
    if row is None:
        raise errors.not_found("contact")
    out = dict(row._mapping)
    out.pop("email_key")
    out.pop("company_id")
    return out


@router.get("")
def list_contacts(company_id: CompanyId):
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
        .select_from(_with_organization())
        .where(contacts.c.company_id == company_id)
        .order_by(func.lower(contacts.c.name))
    )
    with db.engine().connect() as conn:
        return [dict(r._mapping) for r in conn.execute(q)]


@router.post("", status_code=201)
def create_contact(body: ContactIn, user: CurrentUser, company_id: CompanyId):
    with db.write() as conn:
        _check(conn, company_id, body)
        new_id = conn.execute(
            insert(contacts)
            .values(**_values(body), company_id=company_id, **created(user, settings.now()))
            .returning(contacts.c.id)
        ).scalar_one()
        return _get(conn, company_id, new_id)


@router.get("/{contact_id}")
def read_contact(contact_id: int, company_id: CompanyId):
    with db.read() as conn:
        out = _get(conn, company_id, contact_id)
        rows = conn.execute(
            select(deals.c.id, deals.c.name, deals.c.stage, deals.c.value_cents, deals.c.close_date)
            .where(deals.c.company_id == company_id, deals.c.contact_id == contact_id)
            .order_by(deals.c.close_date)
        )
        out["deals"] = [{**r._mapping, "is_late": is_late(r.stage, r.close_date)} for r in rows]
        return out


@router.put("/{contact_id}")
def update_contact(contact_id: int, body: ContactIn, user: CurrentUser, company_id: CompanyId):
    with db.write() as conn:
        _get(conn, company_id, contact_id)
        _check(conn, company_id, body, own_id=contact_id)
        conn.execute(
            update(contacts)
            .where(contacts.c.company_id == company_id, contacts.c.id == contact_id)
            .values(**_values(body), **changed(user, settings.now()))
        )
        return _get(conn, company_id, contact_id)


def _linked(table, company_id: int, contact_id: int):
    return (table.c.company_id == company_id) & (table.c.contact_id == contact_id)


@router.get("/{contact_id}/delete-impact")
def contact_delete_impact(contact_id: int, company_id: CompanyId):
    with db.read() as conn:
        _get(conn, company_id, contact_id)
        n_deals = conn.execute(
            select(func.count()).where(_linked(deals, company_id, contact_id))
        ).scalar_one()
        linked = _linked(activities, company_id, contact_id)
        n_acts = conn.execute(select(func.count()).where(linked)).scalar_one()
        on_deals = conn.execute(
            select(func.count()).where(linked, activities.c.deal_id.is_not(None))
        ).scalar_one()
        n_documents = sum(
            conn.execute(
                select(func.count()).where(_linked(t, company_id, contact_id))
            ).scalar_one()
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
def delete_contact(contact_id: int, user: CurrentUser, company_id: CompanyId):
    """Deals, quotes and invoices stay with no contact; activities stay, marked contact_deleted."""
    with db.write() as conn:
        _get(conn, company_id, contact_id)
        unlinked = changed(user, settings.now())
        conn.execute(
            update(deals)
            .where(_linked(deals, company_id, contact_id))
            .values(contact_id=None, **unlinked)
        )
        conn.execute(
            update(activities)
            .where(_linked(activities, company_id, contact_id))
            .values(contact_id=None, contact_deleted=1, **unlinked)
        )
        for document in billing_documents():
            conn.execute(
                update(document)
                .where(_linked(document, company_id, contact_id))
                .values(contact_id=None, **unlinked)
            )
        conn.execute(
            contacts.delete().where(
                contacts.c.company_id == company_id, contacts.c.id == contact_id
            )
        )
    return Response(status_code=204)
