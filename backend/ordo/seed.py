"""Sample data: a wholesaler's trade customers, built in code with a fixed random seed.

All dates are relative to today(), so the data always looks current. The same "today"
always gives the same data. `python -m ordo.seed` backs up the database, then replaces
everything with this data.
"""

import random
from datetime import date, timedelta

from sqlalchemy import Connection, insert

from ordo import db, settings
from ordo.crm.deals import DEFAULT_PROBABILITY, OPEN_STAGES, STAGE_NAME
from ordo.crm.tables import activities, contacts, deals, organizations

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
    "Dana", "Luis", "Priya", "Sam", "Grace", "Tomás", "Aisha", "Ben", "Chloe", "Daniel", "Elena", "Femi",
    "Hannah", "Ivan", "Jade", "Kenji", "Leah", "Marcus", "Nadia", "Owen", "Paula", "Quinn", "Rosa", "Sean",
    "Tara", "Umar", "Vera", "Will", "Yara", "Zoe",
]
LAST = [
    "Reyes", "Ortega", "Nair", "Okafor", "Lindqvist", "Brennan", "Haddad", "Carver", "Moreau", "Kowalski",
    "Adeyemi", "Fischer", "Tanaka", "Walsh", "Patel", "Novak", "Sutton", "Ibarra", "Clarke", "Mensah",
]
TITLES = [
    "Buyer", "Procurement Manager", "Owner", "Operations Lead", "Purchasing Director", "Category Manager",
    "Head of Operations", "Store Manager", "Facilities Manager",
]
PRODUCTS = [
    "Q1 bulk order", "Annual supply 2027", "Racking refit", "Cold-chain cartons", "Brake-line fittings",
    "Steel shelving", "Cable tray, 1,200 m", "Rooftop units", "Linen storage", "Fire-rated doors",
    "Pallet wrap contract", "Copper fittings restock", "Display fixtures", "Kitchen equipment",
    "Lighting retrofit", "Insulation boards", "Fastener restock", "Workwear supply", "Hinges and runners",
    "Corrugated boxes", "Ductwork package", "Filter supply contract", "Bed frames", "Patient trolleys",
    "Sealants restock", "Paint supply", "Timber decking", "Floor tiles", "Ceiling fans", "Spare parts kit",
]
NOTES = {
    "note": [
        "Prefers deliveries before 10am", "Budget for next year is being set in January",
        "Buyer leaves in January, introduce the new contact", "Asked for samples of the heavier grade",
        "Competitor quoted 6% lower on the base range", "Wants a single invoice per month",
    ],
    "call": [
        "Talked through volume discount for 2027", "Agreed the December delivery window",
        "Checked stock levels for the spring range", "Discussed payment terms", "Walked through the new catalogue",
        "Confirmed the delivery address change",
    ],
    "email": [
        "Sent spec sheets", "Sent the revised quote", "Shared the delivery schedule",
        "Sent the credit application", "Followed up on the trial order", "Sent product photos",
    ],
}
FOLLOW_UPS = [
    "Send revised price list", "Call about delivery dates", "Confirm sample pallets arrived",
    "Chase PO number", "Send updated insurance certificate", "Chase the signed supply contract",
    "Prepare quote", "Site visit to check storage", "Follow up on 60-day credit terms",
    "Book a review meeting", "Send the year-end volume report", "Check the trial order went well",
]

# Won and lost deals per month, oldest month first, so revenue trends upward.
WON_PER_MONTH = [2, 1, 2, 3, 2, 3, 3, 3, 2, 3, 4, 3]
LOST_PER_MONTH = [1, 2, 1, 1, 2, 1, 2, 1, 2, 1, 1, 1]
OPEN_PER_STAGE = {"new": 9, "qualified": 8, "proposal": 8, "negotiation": 8}
LATE_PER_STAGE = {"new": 1, "qualified": 2, "proposal": 2, "negotiation": 2}


def _month_start(today: date, months_ago: int) -> date:
    y, m = today.year, today.month - months_ago
    while m <= 0:
        m += 12
        y -= 1
    return date(y, m, 1)


def build(conn: Connection) -> None:
    rng = random.Random(20261118)
    today = settings.today()
    yesterday = today - timedelta(days=1)

    def at(d: date) -> str:
        return f"{d.isoformat()}T{rng.randint(8, 17):02d}:{rng.choice((0, 10, 15, 20, 30, 40, 45, 50)):02d}:00"

    def between(a: date, b: date) -> date:
        return a + timedelta(days=rng.randint(0, max((b - a).days, 0)))

    # Organizations
    org_rows = []
    for i, (name, industry, domain) in enumerate(ORGS, start=1):
        made = at(today - timedelta(days=rng.randint(380, 700)))
        org_rows.append({
            "id": i, "name": name, "name_key": " ".join(name.lower().split()), "website": f"https://www.{domain}",
            "industry": industry, "notes": None, "created_at": made, "updated_at": made,
        })
    org_rows[0]["notes"] = "Main yard in the north depot. Orders mostly by email."
    org_rows[9]["notes"] = "Six hotels; buys centrally for all of them."
    conn.execute(insert(organizations), org_rows)

    # Contacts: three per organization, plus three with none
    contact_rows = []
    org_contacts: dict[int, list[int]] = {}
    names = [(f, l) for l in LAST for f in FIRST]
    rng.shuffle(names)
    for i in range(1, 61):
        org_id = (i - 1) // 3 + 1 if i <= 57 else None
        first, last = names[i - 1]
        domain = ORGS[org_id - 1][2] if org_id else "mail.example"
        made = at(today - timedelta(days=rng.randint(200, 600)))
        email = f"{first.lower()}.{last.lower()}@{domain}".replace("á", "a") if rng.random() < 0.9 else None
        contact_rows.append({
            "id": i, "name": f"{first} {last}", "email": email, "email_key": email,
            "phone": f"+1 (555) 01{rng.randint(0, 9)}-{rng.randint(1000, 9999)}" if rng.random() < 0.8 else None,
            "job_title": rng.choice(TITLES), "organization_id": org_id,
            "status": rng.choice(("lead", "qualified", "customer", "customer")), "created_at": made, "updated_at": made,
        })
        if org_id:
            org_contacts.setdefault(org_id, []).append(i)
    conn.execute(insert(contacts), contact_rows)

    # Deals, with their stage history
    deal_rows: list[dict] = []
    history: list[dict] = []
    selling_orgs = list(range(1, 20))  # the 20th has no deals

    def new_deal(stage: str, close: date, created: date, end: date) -> dict:
        org_id = rng.choice(selling_orgs)
        value = rng.randint(20, 900) * 100 if rng.random() < 0.85 else rng.randint(900, 2500) * 100
        prob = DEFAULT_PROBABILITY[stage]
        if stage in ("qualified", "proposal", "negotiation") and rng.random() < 0.2:
            prob += rng.choice((-10, 10))
        deal = {
            "id": len(deal_rows) + 1, "name": rng.choice(PRODUCTS), "organization_id": org_id,
            "contact_id": rng.choice(org_contacts[org_id]) if rng.random() < 0.9 else None,
            "stage": stage, "value_cents": value * 100, "probability": prob, "close_date": close.isoformat(),
            "position": 0, "created_at": at(created), "updated_at": at(end),
        }
        deal_rows.append(deal)

        # The path the deal took: created at New (or sometimes Qualified), then onward.
        if stage == "won":
            furthest = "negotiation"
        elif stage == "lost":
            furthest = rng.choices(OPEN_STAGES, weights=(3, 3, 3, 2))[0]
        else:
            furthest = stage
        start = "qualified" if rng.random() < 0.15 and OPEN_STAGES.index(furthest) >= 1 else "new"
        path = OPEN_STAGES[OPEN_STAGES.index(start): OPEN_STAGES.index(furthest) + 1]
        if stage in ("won", "lost"):
            path.append(stage)
        days = max((end - created).days, len(path))
        for n, (a, b) in enumerate(zip(path, path[1:]), start=1):
            when = end if b in ("won", "lost") else created + timedelta(days=days * n // len(path))
            history.append({
                "kind": "stage_change", "description": f"Moved from {STAGE_NAME[a]} to {STAGE_NAME[b]}",
                "happened_at": at(min(when, yesterday)), "deal_id": deal["id"], "contact_id": None,
                "from_stage": a, "to_stage": b,
            })
        return deal

    for months_ago in range(11, -1, -1):
        start = _month_start(today, months_ago)
        last = min(_month_start(today, months_ago - 1) - timedelta(days=1), yesterday)
        if last < start:
            start = last
        idx = 11 - months_ago
        for stage, count in (("won", WON_PER_MONTH[idx]), ("lost", LOST_PER_MONTH[idx])):
            for _ in range(count):
                close = between(start, last)
                new_deal(stage, close, close - timedelta(days=rng.randint(20, 100)), close)

    for stage, count in OPEN_PER_STAGE.items():
        for k in range(count):
            if k < LATE_PER_STAGE[stage]:
                close = today - timedelta(days=rng.randint(1, 30))
                created = close - timedelta(days=rng.randint(25, 70))
            else:
                close = today + timedelta(days=rng.randint(3, 120))
                created = today - timedelta(days=rng.randint(10, 110))
            new_deal(stage, close, created, yesterday)

    for stage in DEFAULT_PROBABILITY:
        # Open columns: soonest close first. Won and Lost: most recent first.
        column = sorted((d for d in deal_rows if d["stage"] == stage), key=lambda d: (d["close_date"], d["id"]), reverse=stage in ("won", "lost"))
        for pos, d in enumerate(column):
            d["position"] = pos
    conn.execute(insert(deals), deal_rows)

    # Notes, calls and emails
    rows = []
    open_deals = [d for d in deal_rows if d["stage"] in OPEN_STAGES]

    def activity(kind: str, text: str, when: date, contact_id, deal_id, follow_up=None, done=False):
        rows.append({
            "kind": kind, "description": text, "happened_at": at(when), "contact_id": contact_id,
            "deal_id": deal_id, "from_stage": None, "to_stage": None,
            "follow_up_date": follow_up.isoformat() if follow_up else None, "follow_up_done": int(done),
        })

    for _ in range(110):
        kind = rng.choice(("note", "call", "call", "email", "email"))
        text = rng.choice(NOTES[kind])
        if rng.random() < 0.7:
            d = rng.choice(deal_rows)
            created = date.fromisoformat(d["created_at"][:10])
            end = min(date.fromisoformat(d["close_date"]), yesterday)
            contact_id = d["contact_id"] if rng.random() < 0.6 else None
            activity(kind, text, between(created, max(end, created)), contact_id, d["id"])
        else:
            c = rng.choice(contact_rows)
            activity(kind, text, today - timedelta(days=rng.randint(1, 360)), c["id"], None)

    # Follow-ups: overdue, due today, upcoming, further out, and done
    plan = [-1, -2, -3, -5, -7] + [0, 0] + [1, 2, 4, 6, 9, 13] + [21, 35, 50]
    for n, offset in enumerate(plan):
        d = open_deals[(n * 7) % len(open_deals)]
        due = today + timedelta(days=offset)
        logged = min(due, today) - timedelta(days=rng.randint(1, 8))
        activity("call" if n % 2 else "email", FOLLOW_UPS[n % len(FOLLOW_UPS)], logged, d["contact_id"], d["id"], due)
    for n in range(12):
        d = deal_rows[(n * 5 + 3) % len(deal_rows)]
        due = min(date.fromisoformat(d["close_date"]), yesterday) - timedelta(days=rng.randint(1, 20))
        activity("email", FOLLOW_UPS[(n + 3) % len(FOLLOW_UPS)], due - timedelta(days=3), d["contact_id"], d["id"], due, True)

    all_rows = sorted(history + rows, key=lambda r: r["happened_at"])
    for r in all_rows:
        r.setdefault("follow_up_date", None)
        r.setdefault("follow_up_done", 0)
        r["contact_deleted"] = 0
        r["deal_deleted"] = 0
        r["created_at"] = r["updated_at"] = r["happened_at"]
    conn.execute(insert(activities), all_rows)


def main() -> None:
    copy = db.reset(build)
    print("Ordo: sample data restored.")
    if copy:
        print(f"Ordo: the previous data was backed up to {copy}")


if __name__ == "__main__":
    main()
