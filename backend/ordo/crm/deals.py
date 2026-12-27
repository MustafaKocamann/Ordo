"""Deals: stages, money, rules, the pipeline move, and the routes."""

import re
from datetime import date
from typing import TypedDict

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import Connection, func, insert, select, update
from sqlalchemy.orm import aliased

from ordo import db, errors, settings
from ordo.auth import CurrentUser, User, changed, created
from ordo.companies import CompanyId
from ordo.crm.activities import record_stage_change
from ordo.crm.tables import activities, author_name, contacts, deals, organizations
from ordo.errors import Text, required, validated

router = APIRouter()


class Stage(TypedDict):
    key: str
    name: str
    probability: int
    open: bool


STAGES: list[Stage] = [
    {"key": "new", "name": "New", "probability": 10, "open": True},
    {"key": "qualified", "name": "Qualified", "probability": 30, "open": True},
    {"key": "proposal", "name": "Proposal", "probability": 60, "open": True},
    {"key": "negotiation", "name": "Negotiation", "probability": 80, "open": True},
    {"key": "won", "name": "Won", "probability": 100, "open": False},
    {"key": "lost", "name": "Lost", "probability": 0, "open": False},
]
STAGE_KEYS = [s["key"] for s in STAGES]
OPEN_STAGES = [s["key"] for s in STAGES if s["open"]]
STAGE_NAME = {s["key"]: s["name"] for s in STAGES}
DEFAULT_PROBABILITY = {s["key"]: s["probability"] for s in STAGES}

NOT_AT_ORG = "This contact isn't at the deal's organization"


# The largest deal value: SQLite and the browser both hold it, and value × probability, exactly.
MAX_VALUE_CENTS = 10_000_000_000_000


def expected_cents(value_cents: int, probability: int) -> int:
    """Value × probability ÷ 100 in whole cents, halves rounded up. Integers only, never round()."""
    return (value_cents * probability + 50) // 100


def is_late(stage: str, close_date: str) -> bool:
    """Open, with a close date before today."""
    return stage in OPEN_STAGES and close_date < settings.today().isoformat()


@router.get("/stages")
def list_stages():
    return STAGES


# Models


def _whole(v, message):
    if isinstance(v, bool) or not isinstance(v, int):
        # Pydantic turns only ValueError into a 422; a TypeError would become a 500.
        raise ValueError(message)  # noqa: TRY004
    return v


def money_cents(v) -> int:
    """An amount of money in whole cents, from $0 to $100 billion: a deal's value, a unit price."""
    v = _whole(v, "Enter an amount of $0 or more")
    if v < 0:
        raise ValueError("Enter an amount of $0 or more")
    if v > MAX_VALUE_CENTS:
        raise ValueError("Enter an amount up to $100 billion")
    return v


class DealIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    name: Text = None
    organization_id: int | None = None
    contact_id: int | None = None
    stage: Text = None
    value_cents: int | None = None
    probability: int | None = None
    close_date: Text = None

    @field_validator("name")
    @classmethod
    def _name(cls, v):
        return required(v, "Enter a name")

    @field_validator("organization_id")
    @classmethod
    def _org(cls, v):
        return required(v, "Choose an organization")

    @field_validator("stage")
    @classmethod
    def _stage(cls, v):
        if v not in STAGE_KEYS:
            raise ValueError("Choose a stage")
        return v

    @field_validator("value_cents", mode="before")
    @classmethod
    def _value(cls, v):
        if v is None or v == "":
            raise ValueError("Enter a value")
        return money_cents(v)

    @field_validator("probability", mode="before")
    @classmethod
    def _probability(cls, v):
        if v is None or v == "":
            raise ValueError("Enter a probability")
        v = _whole(v, "Enter a whole number from 0 to 100")
        if not 0 <= v <= 100:
            raise ValueError("Enter a whole number from 0 to 100")
        return v

    @field_validator("close_date")
    @classmethod
    def _close(cls, v):
        if v is None or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
            raise ValueError("Choose a close date")
        try:
            date.fromisoformat(v)
        except ValueError:
            raise ValueError("Choose a close date") from None
        return v


class MoveIn(BaseModel):
    stage: str
    index: int

    @field_validator("stage")
    @classmethod
    def _stage(cls, v):
        if v not in STAGE_KEYS:
            raise ValueError("Choose a stage")
        return v


# Queries


def _select(company_id: int):
    """The company's deals, with their organization's and contact's names and their activity."""
    main = aliased(contacts)
    of_deal = (activities.c.company_id == company_id) & (activities.c.deal_id == deals.c.id)
    # The next step: the earliest follow-up not done yet. The last activity: the latest one logged.
    next_follow_up = (
        select(func.min(activities.c.follow_up_date))
        .where(of_deal, activities.c.follow_up_date.is_not(None), activities.c.follow_up_done == 0)
        .scalar_subquery()
    )
    last_activity = select(func.max(activities.c.happened_at)).where(of_deal).scalar_subquery()
    # The joins keep to the company too, so a link to another company's row would show no name.
    own_org = (deals.c.organization_id == organizations.c.id) & (
        organizations.c.company_id == company_id
    )
    own_contact = (deals.c.contact_id == main.c.id) & (main.c.company_id == company_id)
    return (
        select(
            deals,
            author_name(deals),
            organizations.c.name.label("organization_name"),
            main.c.name.label("contact_name"),
            next_follow_up.label("next_follow_up"),
            last_activity.label("last_activity_at"),
        )
        .select_from(deals.outerjoin(organizations, own_org).outerjoin(main, own_contact))
        .where(deals.c.company_id == company_id)
    )


def deal_out(row) -> dict:
    d = dict(row._mapping)
    d.pop("company_id", None)
    d["is_late"] = is_late(d["stage"], d["close_date"])
    d["expected_cents"] = expected_cents(d["value_cents"], d["probability"])
    # The day anything last happened on the deal; a deal with no activity counts from the day it was made.
    d["last_activity_on"] = (d.pop("last_activity_at", None) or d["created_at"])[:10]
    return d


def _get(conn: Connection, company_id: int, deal_id: int) -> dict:
    row = conn.execute(_select(company_id).where(deals.c.id == deal_id)).first()
    if row is None:
        raise errors.not_found("deal")
    return deal_out(row)


def _column(conn: Connection, company_id: int, stage: str, without: int | None = None) -> list[int]:
    """The ids in one stage's column of the company's pipeline, in order."""
    q = (
        select(deals.c.id)
        .where(deals.c.company_id == company_id, deals.c.stage == stage)
        .order_by(deals.c.position, deals.c.id)
    )
    if without is not None:
        q = q.where(deals.c.id != without)
    return list(conn.execute(q).scalars())


def _renumber(conn: Connection, company_id: int, ids: list[int]) -> None:
    for pos, deal_id in enumerate(ids):
        conn.execute(
            update(deals)
            .where(deals.c.company_id == company_id, deals.c.id == deal_id)
            .values(position=pos)
        )


def _check_links(conn: Connection, company_id: int, body: DealIn, old: dict | None) -> None:
    """Organization must exist; the main contact must be at it. Checked only when a link changes.
    Another company's organization or contact is refused as a missing one is."""
    if not conn.execute(
        select(organizations.c.id).where(
            organizations.c.company_id == company_id, organizations.c.id == body.organization_id
        )
    ).first():
        raise errors.invalid(
            {"organization_id": "This organization doesn't exist. It may have been deleted."}
        )
    if body.contact_id is None:
        return
    changed = (
        old is None
        or old["organization_id"] != body.organization_id
        or old["contact_id"] != body.contact_id
    )
    if not changed:
        return
    contact_org = conn.execute(
        select(contacts.c.organization_id).where(
            contacts.c.company_id == company_id, contacts.c.id == body.contact_id
        )
    ).first()
    if contact_org is None:
        raise errors.invalid(
            {"contact_id": "This contact doesn't exist. It may have been deleted."}
        )
    if contact_org[0] != body.organization_id:
        raise errors.invalid({"contact_id": NOT_AT_ORG})


def put_on_top(conn: Connection, company_id: int, stage: str, ids: list[int]) -> None:
    """Put these deals of one stage at the top of its column, in this order, the rest below them
    as they were. The import uses it for the deals it adds."""
    rest = [i for i in _column(conn, company_id, stage) if i not in set(ids)]
    _renumber(conn, company_id, [*ids, *rest])


def _change_stage(
    conn: Connection, user: User, company_id: int, deal_id: int, old_stage: str, new_stage: str
) -> None:
    record_stage_change(
        conn,
        user,
        company_id,
        deal_id,
        old_stage,
        new_stage,
        f"Moved from {STAGE_NAME[old_stage]} to {STAGE_NAME[new_stage]}",
    )


# Routes


@router.get("/deals")
def list_deals(company_id: CompanyId):
    order = (deals.c.stage, deals.c.position, deals.c.id)
    with db.engine().connect() as conn:
        return [deal_out(r) for r in conn.execute(_select(company_id).order_by(*order))]


@router.post("/deals", status_code=201)
def create_deal(body: DealIn, user: CurrentUser, company_id: CompanyId):
    """A new deal goes to the top of its stage's column."""
    with db.write() as conn:
        _check_links(conn, company_id, body, None)
        column = _column(conn, company_id, validated(body.stage))
        new_id = conn.execute(
            insert(deals)
            .values(
                **body.model_dump(),
                company_id=company_id,
                position=0,
                **created(user, settings.now()),
            )
            .returning(deals.c.id)
        ).scalar_one()
        _renumber(conn, company_id, [new_id, *column])
        return _get(conn, company_id, new_id)


@router.get("/deals/{deal_id}")
def read_deal(deal_id: int, company_id: CompanyId):
    with db.engine().connect() as conn:
        return _get(conn, company_id, deal_id)


@router.put("/deals/{deal_id}")
def update_deal(deal_id: int, body: DealIn, user: CurrentUser, company_id: CompanyId):
    stage = validated(body.stage)
    with db.write() as conn:
        old = _get(conn, company_id, deal_id)
        _check_links(conn, company_id, body, old)
        values = body.model_dump()
        if stage != old["stage"]:
            # The stage-change rules: default probability and today's close date, unless changed in the same save.
            if body.probability == old["probability"]:
                values["probability"] = DEFAULT_PROBABILITY[stage]
            if stage in ("won", "lost") and body.close_date == old["close_date"]:
                values["close_date"] = settings.today().isoformat()
            _renumber(conn, company_id, _column(conn, company_id, old["stage"], without=deal_id))
            target = _column(conn, company_id, stage, without=deal_id)
            _renumber(conn, company_id, [deal_id, *target])
            _change_stage(conn, user, company_id, deal_id, old["stage"], stage)
        conn.execute(
            update(deals)
            .where(deals.c.company_id == company_id, deals.c.id == deal_id)
            .values(**values, **changed(user, settings.now()))
        )
        return _get(conn, company_id, deal_id)


@router.post("/deals/{deal_id}/move")
def move_deal(deal_id: int, body: MoveIn, user: CurrentUser, company_id: CompanyId):
    """Put the deal at that index in that column, renumbering both columns."""
    with db.write() as conn:
        old = _get(conn, company_id, deal_id)
        target = _column(conn, company_id, body.stage, without=deal_id)
        index = max(0, min(body.index, len(target)))
        target.insert(index, deal_id)
        values: dict = {"stage": body.stage, **changed(user, settings.now())}
        if body.stage != old["stage"]:
            values["probability"] = DEFAULT_PROBABILITY[body.stage]
            if body.stage in ("won", "lost"):
                values["close_date"] = settings.today().isoformat()
            _change_stage(conn, user, company_id, deal_id, old["stage"], body.stage)
        conn.execute(
            update(deals)
            .where(deals.c.company_id == company_id, deals.c.id == deal_id)
            .values(**values)
        )
        _renumber(conn, company_id, target)
        columns = {body.stage: target}
        if body.stage != old["stage"]:
            source = _column(conn, company_id, old["stage"])
            _renumber(conn, company_id, source)
            columns[old["stage"]] = source
        return {"deal": _get(conn, company_id, deal_id), "columns": columns}


@router.get("/deals/{deal_id}/delete-impact")
def deal_delete_impact(deal_id: int, company_id: CompanyId):
    with db.read() as conn:
        _get(conn, company_id, deal_id)
        linked = (activities.c.company_id == company_id) & (activities.c.deal_id == deal_id)
        n = conn.execute(select(func.count()).where(linked)).scalar_one()
        on_contacts = conn.execute(
            select(func.count()).where(linked, activities.c.contact_id.is_not(None))
        ).scalar_one()
        return {
            "activities": n,
            "activities_on_contacts": on_contacts,
            "activities_dashboard_only": n - on_contacts,
        }


@router.delete("/deals/{deal_id}", status_code=204)
def delete_deal(deal_id: int, user: CurrentUser, company_id: CompanyId):
    """Its activities, including stage changes, stay, marked deal_deleted."""
    with db.write() as conn:
        old = _get(conn, company_id, deal_id)
        unlinked = changed(user, settings.now())
        conn.execute(
            update(activities)
            .where(activities.c.company_id == company_id, activities.c.deal_id == deal_id)
            .values(deal_id=None, deal_deleted=1, **unlinked)
        )
        conn.execute(deals.delete().where(deals.c.company_id == company_id, deals.c.id == deal_id))
        _renumber(conn, company_id, _column(conn, company_id, old["stage"]))
    return Response(status_code=204)
