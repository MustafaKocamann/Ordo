"""Organizations: models, rules, queries and routes."""

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import BigInteger, Connection, cast, func, insert, select, update

from ordo import db, errors, rules, settings
from ordo.auth import CurrentUser, changed, created
from ordo.companies import CompanyId
from ordo.crm.deals import OPEN_STAGES, is_late
from ordo.crm.tables import author_name, billing_documents, contacts, deals, organizations
from ordo.errors import Text, required, validated

router = APIRouter(prefix="/organizations")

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
        return rules.website(v)


def name_key(name: str) -> str:
    return " ".join(name.lower().split())


def _check_name(conn: Connection, company_id: int, name: str, own_id: int | None = None) -> None:
    q = select(organizations.c.id).where(
        organizations.c.company_id == company_id, organizations.c.name_key == name_key(name)
    )
    if own_id is not None:
        q = q.where(organizations.c.id != own_id)
    if conn.execute(q).first():
        raise errors.conflict("name", NAME_TAKEN)


def _get(conn: Connection, company_id: int, org_id: int) -> dict:
    row = conn.execute(
        select(organizations, author_name(organizations)).where(
            organizations.c.company_id == company_id, organizations.c.id == org_id
        )
    ).first()
    if row is None:
        raise errors.not_found("organization")
    out = dict(row._mapping)
    out.pop("name_key")
    out.pop("company_id")
    return out


@router.get("")
def list_organizations(company_id: CompanyId):
    contact_count = (
        select(func.count())
        .where(
            contacts.c.company_id == company_id,
            contacts.c.organization_id == organizations.c.id,
        )
        .scalar_subquery()
    )
    is_open = (
        (deals.c.company_id == company_id)
        & (deals.c.organization_id == organizations.c.id)
        & deals.c.stage.in_(OPEN_STAGES)
    )
    open_count = select(func.count()).where(is_open).scalar_subquery()
    # Postgres sums a 64-bit integer as numeric; cast it back so it reaches the browser as a number.
    open_value = (
        select(func.coalesce(cast(func.sum(deals.c.value_cents), BigInteger), 0))
        .where(is_open)
        .scalar_subquery()
    )
    q = select(
        organizations.c.id,
        organizations.c.name,
        organizations.c.website,
        organizations.c.industry,
        contact_count.label("contact_count"),
        open_count.label("open_deal_count"),
        open_value.label("open_value_cents"),
    )
    q = q.where(organizations.c.company_id == company_id).order_by(organizations.c.name_key)
    with db.engine().connect() as conn:
        return [dict(r._mapping) for r in conn.execute(q)]


@router.post("", status_code=201)
def create_organization(body: OrganizationIn, user: CurrentUser, company_id: CompanyId):
    name = validated(body.name)
    with db.write() as conn:
        _check_name(conn, company_id, name)
        new_id = conn.execute(
            insert(organizations)
            .values(
                **body.model_dump(),
                company_id=company_id,
                name_key=name_key(name),
                **created(user, settings.now()),
            )
            .returning(organizations.c.id)
        ).scalar_one()
        return _get(conn, company_id, new_id)


@router.get("/industries")
def list_industries(company_id: CompanyId):
    q = (
        select(organizations.c.industry)
        .where(organizations.c.company_id == company_id, organizations.c.industry.is_not(None))
        .distinct()
        .order_by(organizations.c.industry)
    )
    with db.engine().connect() as conn:
        return conn.execute(q).scalars().all()


@router.get("/{org_id}")
def read_organization(org_id: int, company_id: CompanyId):
    with db.read() as conn:
        out = _get(conn, company_id, org_id)
        out["contacts"] = [
            dict(r._mapping)
            for r in conn.execute(
                select(contacts.c.id, contacts.c.name, contacts.c.job_title, contacts.c.status)
                .where(contacts.c.company_id == company_id, contacts.c.organization_id == org_id)
                .order_by(contacts.c.name)
            )
        ]
        rows = conn.execute(
            select(deals.c.id, deals.c.name, deals.c.stage, deals.c.value_cents, deals.c.close_date)
            .where(deals.c.company_id == company_id, deals.c.organization_id == org_id)
            .order_by(deals.c.close_date)
        )
        out["deals"] = [{**r._mapping, "is_late": is_late(r.stage, r.close_date)} for r in rows]
        return out


@router.put("/{org_id}")
def update_organization(
    org_id: int, body: OrganizationIn, user: CurrentUser, company_id: CompanyId
):
    name = validated(body.name)
    with db.write() as conn:
        _get(conn, company_id, org_id)
        _check_name(conn, company_id, name, own_id=org_id)
        conn.execute(
            update(organizations)
            .where(organizations.c.company_id == company_id, organizations.c.id == org_id)
            .values(
                **body.model_dump(),
                name_key=name_key(name),
                **changed(user, settings.now()),
            )
        )
        return _get(conn, company_id, org_id)


@router.get("/{org_id}/delete-impact")
def organization_delete_impact(org_id: int, company_id: CompanyId):
    with db.read() as conn:
        _get(conn, company_id, org_id)

        def count(table) -> int:
            linked = (table.c.company_id == company_id) & (table.c.organization_id == org_id)
            return conn.execute(select(func.count()).where(linked)).scalar_one()

        n_contacts = count(contacts)
        n_deals = count(deals)
        n_documents = sum(count(t) for t in billing_documents())
        return {"contacts": n_contacts, "deals": n_deals, "documents": n_documents}


@router.delete("/{org_id}", status_code=204)
def delete_organization(org_id: int, user: CurrentUser, company_id: CompanyId):
    """Its contacts, deals, quotes and invoices stay, with no organization."""
    with db.write() as conn:
        _get(conn, company_id, org_id)
        unlinked = changed(user, settings.now())
        for table in (contacts, deals, *billing_documents()):
            conn.execute(
                update(table)
                .where(table.c.company_id == company_id, table.c.organization_id == org_id)
                .values(organization_id=None, **unlinked)
            )
        conn.execute(
            organizations.delete().where(
                organizations.c.company_id == company_id, organizations.c.id == org_id
            )
        )
    return Response(status_code=204)
