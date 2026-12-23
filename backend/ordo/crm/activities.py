"""Activities: notes, calls and emails, follow-ups, and the read-only stage-change entries."""

import re
from datetime import date, datetime

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import Connection, insert, or_, select, update
from sqlalchemy.orm import aliased

from ordo import db, errors, settings
from ordo.auth import CurrentUser, User, changed, created
from ordo.companies import CompanyId
from ordo.crm.tables import activities, author_name, contacts, deals, organizations
from ordo.errors import Text, required

router = APIRouter(prefix="/activities")

KINDS = ("note", "call", "email")
NEEDS_LINK = "Link this to a contact or a deal"
NOT_AT_ORG = "This contact isn't at the deal's organization"
NOT_FUTURE = "This can't be in the future. Use a follow-up date for things still to do"


def _datetime(v: str) -> datetime:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?", v):
        raise ValueError
    return datetime.fromisoformat(v)


class ActivityIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    kind: Text = None
    description: Text = None
    happened_at: Text = None
    contact_id: int | None = None
    deal_id: int | None = None
    follow_up_date: Text = None
    follow_up_done: bool = False

    @field_validator("kind")
    @classmethod
    def _kind(cls, v):
        if v not in KINDS:
            raise ValueError("Choose a type")
        return v

    @field_validator("description")
    @classmethod
    def _description(cls, v):
        return required(v, "Enter a description")

    @field_validator("happened_at")
    @classmethod
    def _happened(cls, v):
        v = required(v, "Enter when it happened")
        try:
            when = _datetime(v)
        except ValueError:
            raise ValueError("Enter when it happened") from None
        if when > settings.now():
            raise ValueError(NOT_FUTURE)
        return when.isoformat(timespec="seconds")

    @field_validator("follow_up_date")
    @classmethod
    def _follow_up(cls, v):
        if v is None:
            return None
        try:
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
                raise ValueError
            date.fromisoformat(v)
        except ValueError:
            raise ValueError("Choose a valid date") from None
        return v

    @field_validator("follow_up_done")
    @classmethod
    def _done(cls, v, info):
        if v and not info.data.get("follow_up_date"):
            raise ValueError("Add a follow-up date first")
        return v


class FollowUpIn(BaseModel):
    done: bool


def record_stage_change(
    conn: Connection,
    user: User,
    company_id: int,
    deal_id: int,
    from_stage: str,
    to_stage: str,
    description: str,
) -> None:
    """Written by deals.py in the same transaction as the stage change. Linked to the deal only."""
    now = settings.now()
    conn.execute(
        insert(activities).values(
            company_id=company_id,
            kind="stage_change",
            description=description,
            happened_at=now.isoformat(),
            deal_id=deal_id,
            contact_id=None,
            from_stage=from_stage,
            to_stage=to_stage,
            contact_deleted=0,
            deal_deleted=0,
            follow_up_date=None,
            follow_up_done=0,
            **created(user, now),
        )
    )


def activity_select(company_id: int):
    """The company's activities with the names of what they're linked to, for timelines and the
    dashboard. The joins keep to the company too."""
    deal_org = aliased(organizations)
    contact_org = aliased(organizations)

    def own(table, link):
        return (link == table.c.id) & (table.c.company_id == company_id)

    return (
        select(
            activities,
            author_name(activities),
            contacts.c.name.label("contact_name"),
            deals.c.name.label("deal_name"),
            deals.c.value_cents.label("deal_value_cents"),
            deal_org.c.name.label("deal_organization_name"),
            contact_org.c.name.label("contact_organization_name"),
        )
        .select_from(
            activities.outerjoin(contacts, own(contacts, activities.c.contact_id))
            .outerjoin(deals, own(deals, activities.c.deal_id))
            .outerjoin(deal_org, own(deal_org, deals.c.organization_id))
            .outerjoin(contact_org, own(contact_org, contacts.c.organization_id))
        )
        .where(activities.c.company_id == company_id)
    )


def activity_out(row) -> dict:
    a = dict(row._mapping)
    a.pop("company_id", None)
    a["contact_deleted"] = bool(a["contact_deleted"])
    a["deal_deleted"] = bool(a["deal_deleted"])
    a["follow_up_done"] = bool(a["follow_up_done"])
    a["organization_name"] = a.pop("deal_organization_name") or a.pop(
        "contact_organization_name", None
    )
    a.pop("contact_organization_name", None)
    return a


def _get(conn: Connection, company_id: int, activity_id: int) -> dict:
    row = conn.execute(activity_select(company_id).where(activities.c.id == activity_id)).first()
    if row is None:
        raise errors.not_found("activity")
    return activity_out(row)


def _check_links(conn: Connection, company_id: int, body: ActivityIn, old: dict | None) -> None:
    """Checked when the activity is created, or when its links change. Another company's contact
    or deal is refused as a missing one is."""
    if old is not None and old["contact_id"] == body.contact_id and old["deal_id"] == body.deal_id:
        return
    if body.contact_id is None and body.deal_id is None:
        raise errors.invalid({"deal_id": NEEDS_LINK})
    contact_org = deal_org = None
    if body.contact_id is not None:
        row = conn.execute(
            select(contacts.c.organization_id).where(
                contacts.c.company_id == company_id, contacts.c.id == body.contact_id
            )
        ).first()
        if row is None:
            raise errors.invalid(
                {"contact_id": "This contact doesn't exist. It may have been deleted."}
            )
        contact_org = row[0]
    if body.deal_id is not None:
        row = conn.execute(
            select(deals.c.organization_id).where(
                deals.c.company_id == company_id, deals.c.id == body.deal_id
            )
        ).first()
        if row is None:
            raise errors.invalid({"deal_id": "This deal doesn't exist. It may have been deleted."})
        deal_org = row[0]
    if (
        body.contact_id is not None
        and body.deal_id is not None
        and (contact_org is None or contact_org != deal_org)
    ):
        raise errors.invalid({"contact_id": NOT_AT_ORG})


def _editable(conn: Connection, company_id: int, activity_id: int) -> dict:
    old = _get(conn, company_id, activity_id)
    if old["kind"] == "stage_change":
        raise errors.read_only()
    return old


@router.get("")
def timeline(company_id: CompanyId, contact_id: int | None = None, deal_id: int | None = None):
    """Newest first. With no filter, every activity. Another company's contact or deal has none
    here, as a missing one has none."""
    q = activity_select(company_id).order_by(
        activities.c.happened_at.desc(), activities.c.id.desc()
    )
    conditions = []
    if contact_id is not None:
        conditions.append(activities.c.contact_id == contact_id)
    if deal_id is not None:
        conditions.append(activities.c.deal_id == deal_id)
    if conditions:
        q = q.where(or_(*conditions))
    with db.engine().connect() as conn:
        return [activity_out(r) for r in conn.execute(q)]


@router.post("", status_code=201)
def create_activity(body: ActivityIn, user: CurrentUser, company_id: CompanyId):
    with db.write() as conn:
        _check_links(conn, company_id, body, None)
        new_id = conn.execute(
            insert(activities)
            .values(
                **body.model_dump(),
                company_id=company_id,
                contact_deleted=0,
                deal_deleted=0,
                from_stage=None,
                to_stage=None,
                **created(user, settings.now()),
            )
            .returning(activities.c.id)
        ).scalar_one()
        return _get(conn, company_id, new_id)


def _own(company_id: int, activity_id: int):
    return (activities.c.company_id == company_id) & (activities.c.id == activity_id)


@router.put("/{activity_id}")
def update_activity(activity_id: int, body: ActivityIn, user: CurrentUser, company_id: CompanyId):
    with db.write() as conn:
        old = _editable(conn, company_id, activity_id)
        _check_links(conn, company_id, body, old)
        values = body.model_dump()
        # A record linked again is no longer "deleted".
        if body.contact_id is not None:
            values["contact_deleted"] = 0
        if body.deal_id is not None:
            values["deal_deleted"] = 0
        conn.execute(
            update(activities)
            .where(_own(company_id, activity_id))
            .values(**values, **changed(user, settings.now()))
        )
        return _get(conn, company_id, activity_id)


@router.patch("/{activity_id}/follow-up")
def set_follow_up_done(
    activity_id: int, body: FollowUpIn, user: CurrentUser, company_id: CompanyId
):
    with db.write() as conn:
        old = _editable(conn, company_id, activity_id)
        if body.done and not old["follow_up_date"]:
            raise errors.invalid({"follow_up_done": "Add a follow-up date first"})
        conn.execute(
            update(activities)
            .where(_own(company_id, activity_id))
            .values(follow_up_done=int(body.done), **changed(user, settings.now()))
        )
        return _get(conn, company_id, activity_id)


@router.delete("/{activity_id}", status_code=204)
def delete_activity(activity_id: int, company_id: CompanyId):
    with db.write() as conn:
        _editable(conn, company_id, activity_id)
        conn.execute(activities.delete().where(_own(company_id, activity_id)))
    return Response(status_code=204)
