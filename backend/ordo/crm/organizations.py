"""Organizations: models, rules, queries and routes."""

import re

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import Connection, func, insert, select, update

from ordo import db, errors, settings
from ordo.crm.deals import OPEN_STAGES, is_late
from ordo.crm.tables import contacts, deals, organizations
from ordo.errors import Text, required, validated

router = APIRouter(prefix="/organizations")

WEBSITE = re.compile(
    r"^https?://([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9](:\d+)?([/?#]\S*)?$",
    re.IGNORECASE,
)
NAME_TAKEN = "An organization with this name already exists"


class OrganizationIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    name: Text = None
    website: Text = None
    industry: Text = None
    notes: Text = None

    @field_validator("name")
    @classmethod
    def _name(cls, v):
        return required(v, "Enter a name")

    @field_validator("website")
    @classmethod
    def _website(cls, v):
        if v is None:
            return None
        if not re.match(r"^[a-z][a-z0-9+.-]*://", v, re.IGNORECASE):
            v = "https://" + v
        if not WEBSITE.match(v):
            raise ValueError("Enter a valid web address, like example.com")
        return v


def name_key(name: str) -> str:
    return " ".join(name.lower().split())


def _check_name(conn: Connection, name: str, own_id: int | None = None) -> None:
    q = select(organizations.c.id).where(organizations.c.name_key == name_key(name))
    if own_id is not None:
        q = q.where(organizations.c.id != own_id)
    if conn.execute(q).first():
        raise errors.conflict("name", NAME_TAKEN)


def _get(conn: Connection, org_id: int) -> dict:
    row = conn.execute(select(organizations).where(organizations.c.id == org_id)).first()
    if row is None:
        raise errors.not_found("organization")
    out = dict(row._mapping)
    out.pop("name_key")
    return out


@router.get("")
def list_organizations():
    contact_count = (
        select(func.count())
        .where(contacts.c.organization_id == organizations.c.id)
        .scalar_subquery()
    )
    is_open = (deals.c.organization_id == organizations.c.id) & deals.c.stage.in_(OPEN_STAGES)
    open_count = select(func.count()).where(is_open).scalar_subquery()
    open_value = (
        select(func.coalesce(func.sum(deals.c.value_cents), 0)).where(is_open).scalar_subquery()
    )
    q = select(
        organizations.c.id,
        organizations.c.name,
        organizations.c.website,
        organizations.c.industry,
        contact_count.label("contact_count"),
        open_count.label("open_deal_count"),
        open_value.label("open_value_cents"),
    ).order_by(organizations.c.name_key)
    with db.engine().connect() as conn:
        return [dict(r._mapping) for r in conn.execute(q)]


@router.post("", status_code=201)
def create_organization(body: OrganizationIn):
    now = settings.now().isoformat()
    name = validated(body.name)
    with db.write() as conn:
        _check_name(conn, name)
        new_id = conn.execute(
            insert(organizations)
            .values(**body.model_dump(), name_key=name_key(name), created_at=now, updated_at=now)
            .returning(organizations.c.id)
        ).scalar_one()
        return _get(conn, new_id)


@router.get("/industries")
def list_industries():
    q = (
        select(organizations.c.industry)
        .where(organizations.c.industry.is_not(None))
        .distinct()
        .order_by(organizations.c.industry)
    )
    with db.engine().connect() as conn:
        return conn.execute(q).scalars().all()


@router.get("/{org_id}")
def read_organization(org_id: int):
    with db.engine().connect() as conn:
        out = _get(conn, org_id)
        out["contacts"] = [
            dict(r._mapping)
            for r in conn.execute(
                select(contacts.c.id, contacts.c.name, contacts.c.job_title, contacts.c.status)
                .where(contacts.c.organization_id == org_id)
                .order_by(contacts.c.name)
            )
        ]
        rows = conn.execute(
            select(deals.c.id, deals.c.name, deals.c.stage, deals.c.value_cents, deals.c.close_date)
            .where(deals.c.organization_id == org_id)
            .order_by(deals.c.close_date)
        )
        out["deals"] = [{**r._mapping, "is_late": is_late(r.stage, r.close_date)} for r in rows]
        return out


@router.put("/{org_id}")
def update_organization(org_id: int, body: OrganizationIn):
    name = validated(body.name)
    with db.write() as conn:
        _get(conn, org_id)
        _check_name(conn, name, own_id=org_id)
        conn.execute(
            update(organizations)
            .where(organizations.c.id == org_id)
            .values(
                **body.model_dump(),
                name_key=name_key(name),
                updated_at=settings.now().isoformat(),
            )
        )
        return _get(conn, org_id)


@router.get("/{org_id}/delete-impact")
def organization_delete_impact(org_id: int):
    with db.engine().connect() as conn:
        _get(conn, org_id)
        n_contacts = conn.execute(
            select(func.count()).where(contacts.c.organization_id == org_id)
        ).scalar_one()
        n_deals = conn.execute(
            select(func.count()).where(deals.c.organization_id == org_id)
        ).scalar_one()
        return {"contacts": n_contacts, "deals": n_deals}


@router.delete("/{org_id}", status_code=204)
def delete_organization(org_id: int):
    """Its contacts and deals stay, with no organization."""
    with db.write() as conn:
        _get(conn, org_id)
        now = settings.now().isoformat()
        conn.execute(
            update(contacts)
            .where(contacts.c.organization_id == org_id)
            .values(organization_id=None, updated_at=now)
        )
        conn.execute(
            update(deals)
            .where(deals.c.organization_id == org_id)
            .values(organization_id=None, updated_at=now)
        )
        conn.execute(organizations.delete().where(organizations.c.id == org_id))
    return Response(status_code=204)
