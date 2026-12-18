"""Sample data: a wholesaler's trade customers, built in code with a fixed random seed.

All dates are relative to today(), so the data always looks current. The same "today"
always gives the same data. `python -m ordo.seed` replaces everything with this data: on
Supabase after the project's ID is typed, with no backup; with `--local`, on the local SQLite file,
after backing it up and without asking.
"""

import argparse
import os
import random
import sys
from collections.abc import Callable
from datetime import date, timedelta
from itertools import pairwise

from sqlalchemy import Connection, insert

from ordo import db, settings
from ordo.crm.deals import DEFAULT_PROBABILITY, OPEN_STAGES, STAGE_NAME
from ordo.crm.tables import activities, contacts, deals, organizations, products

ORGS = [
    ("Northgate Supply", "Building supply", "northgatesupply.example"),
    ("Harbor Point Hardware", "Hardware retail", "harborpoint.example"),
    ("Keystone Building Supply", "Building supply", "keystonebuilding.example"),
    ("Brightline Foods", "Food distribution", "brightlinefoods.example"),
    ("Meridian Auto Parts", "Automotive parts", "meridianauto.example"),
    ("Alder & Finch Furniture", "Furniture", "alderfinch.example"),
    ("Corbel Packaging", "Packaging", "corbelpack.example"),
    ("Sable Electrical Contractors", "Electrical contracting", "sableelectrical.example"),
    ("Northwind Climate Services", "HVAC", "northwindclimate.example"),
    ("Ridgeway Hotel Group", "Hospitality", "ridgewayhotels.example"),
    ("Sterling Medical Supply", "Hospital supply", "sterlingmedical.example"),
    ("Bluewater Foodservice", "Food distribution", "bluewaterfood.example"),
    ("Ironbridge Builders Merchants", "Building supply", "ironbridge.example"),
    ("Tallow & Pine Interiors", "Furniture", "tallowpine.example"),
    ("Crestline Auto Group", "Automotive parts", "crestlineauto.example"),
    ("Fairhaven Care Supplies", "Hospital supply", "fairhavencare.example"),
    ("Copperfield Packaging", "Packaging", "copperfieldpack.example"),
    ("Summit Mechanical", "HVAC", "summitmech.example"),
    ("Lakeshore Hotels", "Hospitality", "lakeshorehotels.example"),
    ("Oakmont Hardware Co.", "Hardware retail", "oakmonthardware.example"),  # no deals yet
]

FIRST = [
    "Dana",
    "Luis",
    "Priya",
    "Sam",
    "Grace",
    "Tomás",
    "Aisha",
    "Ben",
    "Chloe",
    "Daniel",
    "Elena",
    "Femi",
    "Hannah",
    "Ivan",
    "Jade",
    "Kenji",
    "Leah",
    "Marcus",
    "Nadia",
    "Owen",
    "Paula",
    "Quinn",
    "Rosa",
    "Sean",
    "Tara",
    "Umar",
    "Vera",
    "Will",
    "Yara",
    "Zoe",
]
LAST = [
    "Reyes",
    "Ortega",
    "Nair",
    "Okafor",
    "Lindqvist",
    "Brennan",
    "Haddad",
    "Carver",
    "Moreau",
    "Kowalski",
    "Adeyemi",
    "Fischer",
    "Tanaka",
    "Walsh",
    "Patel",
    "Novak",
    "Sutton",
    "Ibarra",
    "Clarke",
    "Mensah",
]
TITLES = [
    "Buyer",
    "Procurement Manager",
    "Owner",
    "Operations Lead",
    "Purchasing Director",
    "Category Manager",
    "Head of Operations",
    "Store Manager",
    "Facilities Manager",
]
PRODUCTS = [
    "Q1 bulk order",
    "Annual supply 2027",
    "Racking refit",
    "Cold-chain cartons",
    "Brake-line fittings",
    "Steel shelving",
    "Cable tray, 1,200 m",
    "Rooftop units",
    "Linen storage",
    "Fire-rated doors",
    "Pallet wrap contract",
    "Copper fittings restock",
    "Display fixtures",
    "Kitchen equipment",
    "Lighting retrofit",
    "Insulation boards",
    "Fastener restock",
    "Workwear supply",
    "Hinges and runners",
    "Corrugated boxes",
    "Ductwork package",
    "Filter supply contract",
    "Bed frames",
    "Patient trolleys",
    "Sealants restock",
    "Paint supply",
    "Timber decking",
    "Floor tiles",
    "Ceiling fans",
    "Spare parts kit",
]
# The wholesaler's own catalogue: name, unit price in cents, description, archived.
CATALOG = [
    ("Steel shelving bay, 2 m", 18900, "Galvanised, five shelves, 250 kg per shelf.", False),
    ("Pallet racking upright", 14250, "3 m upright frame for selective racking.", False),
    ("Cold-chain carton, large", 385, "Insulated, for chilled food deliveries.", False),
    ("Corrugated box, double wall", 185, "600 x 400 x 400 mm, sold in packs of 25.", False),
    ("Pallet wrap, 500 mm roll", 2490, "23 micron cast stretch film.", False),
    ("Brake-line fitting set", 4675, None, False),
    ("Copper pipe fitting, 15 mm", 260, "Solder ring elbow.", False),
    ("Cable tray, 3 m length", 3150, "Perforated, hot-dip galvanised.", False),
    ("Rooftop HVAC unit", 420000, "Packaged unit, 10 kW, with a two-year warranty.", False),
    ("Fire-rated door, 60 min", 61500, "Single leaf, with frame and closer.", False),
    ("LED high-bay light", 12800, "150 W, for warehouses and workshops.", False),
    ("Insulation board, 100 mm", 2275, "PIR board, 1200 x 2400 mm.", False),
    ("Hi-vis workwear jacket", 3995, "Waterproof, in five sizes.", False),
    ("Fluorescent tube, 1.5 m", 499, "Replaced by the LED range.", True),
    ("Timber pallet, Euro", 1450, "Replaced by the plastic pallet hire scheme.", True),
    ("Paper packing tape", 675, None, True),
]


def _products(today: date) -> list[dict]:
    """Fixed, with no draw from the random generator, so every other sample record stays as it was."""
    rows = []
    for i, (name, price_cents, description, archived) in enumerate(CATALOG, start=1):
        made = f"{(today - timedelta(days=400 - 20 * i)).isoformat()}T09:00:00"
        rows.append(
            {
                "id": i,
                "name": name,
                "name_key": " ".join(name.lower().split()),
                "description": description,
                "unit_price_cents": price_cents,
                "archived": int(archived),
                "created_at": made,
                "updated_at": made,
            }
        )
    return rows


NOTES = {
    "note": [
        "Prefers deliveries before 10am",
        "Budget for next year is being set in January",
        "Buyer leaves in January, introduce the new contact",
        "Asked for samples of the heavier grade",
        "Competitor quoted 6% lower on the base range",
        "Wants a single invoice per month",
    ],
    "call": [
        "Talked through volume discount for 2027",
        "Agreed the December delivery window",
        "Checked stock levels for the spring range",
        "Discussed payment terms",
        "Walked through the new catalogue",
        "Confirmed the delivery address change",
    ],
    "email": [
        "Sent spec sheets",
        "Sent the revised quote",
        "Shared the delivery schedule",
        "Sent the credit application",
        "Followed up on the trial order",
        "Sent product photos",
    ],
}
FOLLOW_UPS = [
    "Send revised price list",
    "Call about delivery dates",
    "Confirm sample pallets arrived",
    "Chase PO number",
    "Send updated insurance certificate",
    "Chase the signed supply contract",
    "Prepare quote",
    "Site visit to check storage",
    "Follow up on 60-day credit terms",
    "Book a review meeting",
    "Send the year-end volume report",
    "Check the trial order went well",
]

# Won and lost deals per month, oldest month first, so revenue trends upward.
WON_PER_MONTH = [2, 1, 2, 3, 2, 3, 3, 3, 2, 3, 4, 3]
LOST_PER_MONTH = [1, 2, 1, 1, 2, 1, 2, 1, 2, 1, 1, 1]
OPEN_PER_STAGE = {"new": 9, "qualified": 8, "proposal": 8, "negotiation": 8}
LATE_PER_STAGE = {"new": 1, "qualified": 2, "proposal": 2, "negotiation": 2}


def _month_start(today: date, months_ago: int) -> date:
    """The first day of the month `months_ago` before today's (negative: after it)."""
    y, m = divmod(today.year * 12 + today.month - 1 - months_ago, 12)
    return date(y, m + 1, 1)


SELLING_ORGS = list(range(1, 20))  # the 20th organization has no deals


def _at(rng: random.Random, d: date) -> str:
    """A time on day `d` during working hours."""
    hour = rng.randint(8, 17)
    minute = rng.choice((0, 10, 15, 20, 30, 40, 45, 50))
    return f"{d.isoformat()}T{hour:02d}:{minute:02d}:00"


def _between(rng: random.Random, a: date, b: date) -> date:
    return a + timedelta(days=rng.randint(0, max((b - a).days, 0)))


def _organizations(rng: random.Random, today: date) -> list[dict]:
    rows = []
    for i, (name, industry, domain) in enumerate(ORGS, start=1):
        made = _at(rng, today - timedelta(days=rng.randint(380, 700)))
        rows.append(
            {
                "id": i,
                "name": name,
                "name_key": " ".join(name.lower().split()),
                "website": f"https://www.{domain}",
                "industry": industry,
                "notes": None,
                "created_at": made,
                "updated_at": made,
            }
        )
    rows[0]["notes"] = "Main yard in the north depot. Orders mostly by email."
    rows[9]["notes"] = "Six hotels; buys centrally for all of them."
    return rows


def _contacts(rng: random.Random, today: date) -> tuple[list[dict], dict[int, list[int]]]:
    """Three contacts per organization plus three with none, and each organization's contacts."""
    rows = []
    org_contacts: dict[int, list[int]] = {}
    names = [(f, l) for l in LAST for f in FIRST]
    rng.shuffle(names)
    for i in range(1, 61):
        org_id = (i - 1) // 3 + 1 if i <= 57 else None
        first, last = names[i - 1]
        domain = ORGS[org_id - 1][2] if org_id else "mail.example"
        made = _at(rng, today - timedelta(days=rng.randint(200, 600)))
        email = (
            f"{first.lower()}.{last.lower()}@{domain}".replace("á", "a")
            if rng.random() < 0.9
            else None
        )
        rows.append(
            {
                "id": i,
                "name": f"{first} {last}",
                "email": email,
                "email_key": email,
                "phone": f"+1 (555) 01{rng.randint(0, 9)}-{rng.randint(1000, 9999)}"
                if rng.random() < 0.8
                else None,
                "job_title": rng.choice(TITLES),
                "organization_id": org_id,
                "status": rng.choice(("lead", "qualified", "customer", "customer")),
                "created_at": made,
                "updated_at": made,
            }
        )
        if org_id:
            org_contacts.setdefault(org_id, []).append(i)
    return rows, org_contacts


def _stage_path(rng: random.Random, stage: str) -> list[str]:
    """The stages a deal went through: from New (or sometimes Qualified) to where it is now."""
    if stage == "won":
        furthest = "negotiation"
    elif stage == "lost":
        furthest = rng.choices(OPEN_STAGES, weights=(3, 3, 3, 2))[0]
    else:
        furthest = stage
    start = "qualified" if rng.random() < 0.15 and OPEN_STAGES.index(furthest) >= 1 else "new"
    path = OPEN_STAGES[OPEN_STAGES.index(start) : OPEN_STAGES.index(furthest) + 1]
    if stage in ("won", "lost"):
        path.append(stage)
    return path


def _new_deal(
    rng: random.Random,
    deal_id: int,
    org_contacts: dict[int, list[int]],
    stage: str,
    when: tuple[date, date, date],
) -> tuple[dict, list[dict]]:
    """A deal and its stage history. `when` is its close date, the day it was made and its last day."""
    close, created, end = when
    org_id = rng.choice(SELLING_ORGS)
    value = rng.randint(20, 900) * 100 if rng.random() < 0.85 else rng.randint(900, 2500) * 100
    prob = DEFAULT_PROBABILITY[stage]
    if stage in OPEN_STAGES[1:] and rng.random() < 0.2:  # open stages after New
        prob += rng.choice((-10, 10))
    deal = {
        "id": deal_id,
        "name": rng.choice(PRODUCTS),
        "organization_id": org_id,
        "contact_id": rng.choice(org_contacts[org_id]) if rng.random() < 0.9 else None,
        "stage": stage,
        "value_cents": value * 100,
        "probability": prob,
        "close_date": close.isoformat(),
        "position": 0,
        "created_at": _at(rng, created),
        "updated_at": _at(rng, end),
    }
    path = _stage_path(rng, stage)
    yesterday = settings.today() - timedelta(days=1)
    days = max((end - created).days, len(path))
    history = []
    for n, (a, b) in enumerate(pairwise(path), start=1):
        moved = end if b in ("won", "lost") else created + timedelta(days=days * n // len(path))
        history.append(
            {
                "kind": "stage_change",
                "description": f"Moved from {STAGE_NAME[a]} to {STAGE_NAME[b]}",
                "happened_at": _at(rng, min(moved, yesterday)),
                "deal_id": deal_id,
                "contact_id": None,
                "from_stage": a,
                "to_stage": b,
            }
        )
    return deal, history


def _deals(
    rng: random.Random, today: date, org_contacts: dict[int, list[int]]
) -> tuple[list[dict], list[dict]]:
    """Closed deals over the last twelve months, then the open ones, and their stage history."""
    yesterday = today - timedelta(days=1)
    rows: list[dict] = []
    history: list[dict] = []

    def add(stage: str, when: tuple[date, date, date]) -> None:
        deal, steps = _new_deal(rng, len(rows) + 1, org_contacts, stage, when)
        rows.append(deal)
        history.extend(steps)

    for months_ago in range(11, -1, -1):
        last = min(_month_start(today, months_ago - 1) - timedelta(days=1), yesterday)
        start = min(_month_start(today, months_ago), last)
        idx = 11 - months_ago
        for stage, count in (("won", WON_PER_MONTH[idx]), ("lost", LOST_PER_MONTH[idx])):
            for _ in range(count):
                close = _between(rng, start, last)
                add(stage, (close, close - timedelta(days=rng.randint(20, 100)), close))

    for stage, count in OPEN_PER_STAGE.items():
        for k in range(count):
            if k < LATE_PER_STAGE[stage]:
                close = today - timedelta(days=rng.randint(1, 30))
                created = close - timedelta(days=rng.randint(25, 70))
            else:
                close = today + timedelta(days=rng.randint(3, 120))
                created = today - timedelta(days=rng.randint(10, 110))
            add(stage, (close, created, yesterday))

    for stage in DEFAULT_PROBABILITY:
        # Open columns: soonest close first. Won and Lost: most recent first.
        column = sorted(
            (d for d in rows if d["stage"] == stage),
            key=lambda d: (d["close_date"], d["id"]),
            reverse=stage in ("won", "lost"),
        )
        for pos, d in enumerate(column):
            d["position"] = pos
    return rows, history


def _activity(
    rng: random.Random,
    kind: str,
    text: str,
    when: date,
    links: tuple[int | None, int | None],
    follow_up: date | None = None,
    done: bool = False,
) -> dict:
    """A note, call or email; `links` is its contact and its deal."""
    contact_id, deal_id = links
    return {
        "kind": kind,
        "description": text,
        "happened_at": _at(rng, when),
        "contact_id": contact_id,
        "deal_id": deal_id,
        "from_stage": None,
        "to_stage": None,
        "follow_up_date": follow_up.isoformat() if follow_up else None,
        "follow_up_done": int(done),
    }


def _activities(
    rng: random.Random, today: date, deal_rows: list[dict], contact_rows: list[dict]
) -> list[dict]:
    """Notes, calls and emails; then follow-ups overdue, due today, upcoming, further out, done."""
    yesterday = today - timedelta(days=1)
    rows = []
    open_deals = [d for d in deal_rows if d["stage"] in OPEN_STAGES]

    for _ in range(110):
        kind = rng.choice(("note", "call", "call", "email", "email"))
        text = rng.choice(NOTES[kind])
        if rng.random() < 0.7:
            d = rng.choice(deal_rows)
            created = date.fromisoformat(d["created_at"][:10])
            end = min(date.fromisoformat(d["close_date"]), yesterday)
            contact_id = d["contact_id"] if rng.random() < 0.6 else None
            when = _between(rng, created, max(end, created))
            rows.append(_activity(rng, kind, text, when, (contact_id, d["id"])))
        else:
            c = rng.choice(contact_rows)
            when = today - timedelta(days=rng.randint(1, 360))
            rows.append(_activity(rng, kind, text, when, (c["id"], None)))

    plan = [-1, -2, -3, -5, -7] + [0, 0] + [1, 2, 4, 6, 9, 13] + [21, 35, 50]
    for n, offset in enumerate(plan):
        d = open_deals[(n * 7) % len(open_deals)]
        due = today + timedelta(days=offset)
        logged = min(due, today) - timedelta(days=rng.randint(1, 8))
        kind = "call" if n % 2 else "email"
        text = FOLLOW_UPS[n % len(FOLLOW_UPS)]
        rows.append(_activity(rng, kind, text, logged, (d["contact_id"], d["id"]), due))
    for n in range(12):
        d = deal_rows[(n * 5 + 3) % len(deal_rows)]
        due = min(date.fromisoformat(d["close_date"]), yesterday) - timedelta(
            days=rng.randint(1, 20)
        )
        text = FOLLOW_UPS[(n + 3) % len(FOLLOW_UPS)]
        links = (d["contact_id"], d["id"])
        rows.append(_activity(rng, "email", text, due - timedelta(days=3), links, due, True))
    return rows


def build(conn: Connection) -> None:
    rng = random.Random(20261118)
    today = settings.today()
    conn.execute(insert(organizations), _organizations(rng, today))
    contact_rows, org_contacts = _contacts(rng, today)
    conn.execute(insert(contacts), contact_rows)
    deal_rows, history = _deals(rng, today, org_contacts)
    conn.execute(insert(deals), deal_rows)

    all_rows = sorted(
        history + _activities(rng, today, deal_rows, contact_rows),
        key=lambda r: r["happened_at"],
    )
    for r in all_rows:
        r.setdefault("follow_up_date", None)
        r.setdefault("follow_up_done", 0)
        r["contact_deleted"] = 0
        r["deal_deleted"] = 0
        r["created_at"] = r["updated_at"] = r["happened_at"]
    conn.execute(insert(activities), all_rows)
    conn.execute(insert(products), _products(today))


QUESTION = (
    "This replaces all data in Supabase project {ref} with the sample data, for everyone. "
    "Type the project ID to go on: "
)


def _id_typed(ask: Callable[[str], str]) -> Callable[[str], bool]:
    """The reset's confirmation: true only when the answer is the project's ID itself."""

    def confirm(ref: str) -> bool:
        try:
            answer = ask(QUESTION.format(ref=ref)).strip()
        except (EOFError, KeyboardInterrupt):
            return False
        return bool(answer) and answer.lower() == ref.lower()

    return confirm


def main(argv: list[str] | None = None, ask: Callable[[str], str] = input) -> int:
    parser = argparse.ArgumentParser(prog="python -m ordo.seed", description=__doc__)
    parser.add_argument("--local", action="store_true", help="reset data/ordo-local.db instead")
    if parser.parse_args(argv).local:
        os.environ["ORDO_LOCAL"] = "1"
    try:
        copy = db.reset(build, _id_typed(ask))
    except settings.WrongProject as wrong:
        print(wrong)
        print("Nothing was changed.")
        return 1
    except db.NotConfirmed:
        print("Nothing was changed.")
        return 1
    print("Ordo: sample data restored.")
    if copy:
        print(f"Ordo: the previous data was backed up to {copy}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
