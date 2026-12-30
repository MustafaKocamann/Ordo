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

from sqlalchemy import Connection, Table, insert

from ordo import auth, db, settings
from ordo.accounting import journal
from ordo.billing.tables import bills, invoice_lines, invoices, quote_lines, quotes
from ordo.companies import companies, memberships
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


# Quotes: organization, stored status, issued days ago, valid for days, lines as (product id,
# quantity), notes. The quote goes to the organization's first contact.
SAMPLE_QUOTES = [
    (1, "accepted", 75, 30, [(1, 12), (2, 8)], "Delivery to the north depot."),
    (4, "accepted", 62, 30, [(3, 400), (4, 1000)], None),
    (10, "declined", 55, 30, [(9, 6)], "Price held until the end of the month."),
    (5, "sent", 50, 30, [(6, 30), (7, 12)], None),  # expired
    (8, "accepted", 41, 30, [(7, 40), (10, 24)], None),
    (7, "declined", 33, 21, [(4, 2000), (5, 60)], None),
    (2, "sent", 12, 30, [(1, 4), (12, 20)], "Includes delivery within 25 miles."),
    (9, "sent", 6, 30, [(8, 2)], None),
    (11, "draft", 3, 30, [(11, 150)], None),
    (3, "draft", 0, 30, [(1, 10), (2, 10), (10, 6)], None),
]
# Invoices: organization, the quote it came from (its lines are the quote's), stored status,
# issued days ago, due in days, paid days ago, lines of its own.
SAMPLE_INVOICES = [
    (1, 1, "paid", 70, 30, 48, []),
    (4, 2, "paid", 58, 30, 30, []),
    (14, None, "sent", 50, 30, None, [(2, 16)]),  # overdue
    (6, None, "paid", 45, 30, 20, [(5, 120)]),
    (8, 5, "sent", 38, 30, None, []),  # overdue
    (15, None, "paid", 25, 14, 12, [(12, 40)]),
    (12, None, "sent", 10, 30, None, [(3, 800)]),
    (13, None, "draft", 1, 30, None, [(10, 10), (11, 40)]),
    # A year of older ones before them, for Profit and loss's chart, rising as the won deals do.
    # Each line's product was in the catalogue on the invoice's date. Three are still unpaid, so
    # Aged balances has an invoice 31-60, 61-90 and more than 90 days overdue.
    (2, None, "paid", 345, 30, 320, [(1, 30)]),
    (3, None, "paid", 330, 30, 305, [(2, 36)]),
    (5, None, "paid", 315, 30, 290, [(1, 20)]),
    (7, None, "paid", 300, 30, 275, [(4, 1500)]),
    (9, None, "paid", 285, 30, 260, [(2, 60)]),
    (10, None, "paid", 270, 30, 245, [(6, 80)]),
    (11, None, "paid", 255, 30, 230, [(1, 40)]),
    (12, None, "paid", 240, 30, 215, [(3, 1200)]),
    (13, None, "paid", 225, 30, 200, [(2, 50)]),
    (14, None, "paid", 210, 30, 185, [(9, 1), (8, 60)]),
    (15, None, "paid", 195, 30, 170, [(10, 8)]),
    (16, None, "paid", 180, 30, 155, [(1, 45)]),
    (17, None, "paid", 178, 30, 153, [(5, 100)]),
    (18, None, "sent", 165, 30, None, [(9, 3)]),  # overdue 135 days
    (19, None, "paid", 150, 30, 125, [(11, 40)]),
    (1, None, "paid", 135, 30, 110, [(1, 50)]),
    (4, None, "paid", 120, 30, 95, [(3, 2000)]),
    (6, None, "sent", 105, 30, None, [(10, 12)]),  # overdue 75 days
    (8, None, "paid", 90, 30, 65, [(11, 80)]),
    (2, None, "sent", 85, 30, None, [(12, 90)]),  # overdue 55 days
    (9, None, "paid", 75, 30, 50, [(9, 2)]),
    (12, None, "paid", 68, 30, 43, [(11, 30)]),
]
# Bills: supplier, its bill number, category, amount in cents, dated days ago, due in days, paid
# days ago (None: unpaid).
SAMPLE_BILLS = [
    ("Allied Steel Mills", "ASM-20817", "raw_materials", 1_284_000, 64, 30, 36),
    ("Riverbank Logistics", "RL-5521", "shipping", 186_450, 52, 30, 25),
    ("Crown Property Partners", "CPP-2026-11", "rent", 450_000, 48, 14, 35),
    ("Metro Power & Light", "MPL-884120", "utilities", 61_237, 40, 21, 22),
    ("Packright Materials", "PR-11902", "inventory", 342_810, 45, 30, None),
    ("Ledgerly Software", "LS-77310", "software", 14_900, 33, 30, None),
    ("Hollis & Grant Accountants", "HG-0412", "professional_services", 220_000, 28, 14, None),
    ("Crown Property Partners", "CPP-2026-12", "rent", 450_000, 18, 14, None),
    ("Eastside Office Supply", "EOS-3391", "office_supplies", 8_765, 9, 30, None),
    ("Riverbank Logistics", "RL-5604", "shipping", 97_320, 6, 30, None),
    ("Allied Steel Mills", "ASM-21044", "raw_materials", 935_500, 4, 45, None),
    ("Brightwork Equipment Hire", "BEH-7781", "equipment", 128_000, 2, 30, None),
    # A year of older ones before them, for Profit and loss's chart: the rent every 30 days (so a
    # month can have two), the power, the software each quarter, and the materials, shipping and
    # stock as orders came in. Three are still unpaid, for Aged balances' older buckets.
    ("Crown Property Partners", "CPP-2026-01", "rent", 450_000, 348, 14, 336),
    ("Crown Property Partners", "CPP-2026-02", "rent", 450_000, 318, 14, 306),
    ("Crown Property Partners", "CPP-2026-03", "rent", 450_000, 288, 14, 276),
    ("Crown Property Partners", "CPP-2026-04", "rent", 450_000, 258, 14, 246),
    ("Crown Property Partners", "CPP-2026-05", "rent", 450_000, 228, 14, 216),
    ("Crown Property Partners", "CPP-2026-06", "rent", 450_000, 198, 14, 186),
    ("Crown Property Partners", "CPP-2026-07", "rent", 450_000, 168, 14, 156),
    ("Crown Property Partners", "CPP-2026-08", "rent", 450_000, 138, 14, 126),
    ("Crown Property Partners", "CPP-2026-09", "rent", 450_000, 108, 14, 96),
    ("Crown Property Partners", "CPP-2026-10", "rent", 450_000, 78, 14, 66),
    ("Metro Power & Light", "MPL-881102", "utilities", 89_012, 340, 21, 322),
    ("Metro Power & Light", "MPL-881530", "utilities", 84_067, 312, 21, 294),
    ("Metro Power & Light", "MPL-881944", "utilities", 78_120, 280, 21, 262),
    ("Metro Power & Light", "MPL-882371", "utilities", 69_045, 250, 21, 232),
    ("Metro Power & Light", "MPL-882806", "utilities", 61_310, 222, 21, 204),
    ("Metro Power & Light", "MPL-883215", "utilities", 52_288, 190, 21, 172),
    ("Metro Power & Light", "MPL-883649", "utilities", 54_102, 160, 21, 142),
    ("Metro Power & Light", "MPL-884077", "utilities", 61_455, 130, 21, 112),
    ("Metro Power & Light", "MPL-884098", "utilities", 65_230, 100, 21, 82),
    ("Metro Power & Light", "MPL-884109", "utilities", 70_184, 70, 21, 52),
    ("Ledgerly Software", "LS-76120", "software", 44_700, 333, 30, 310),
    ("Ledgerly Software", "LS-76540", "software", 44_700, 243, 30, 220),
    ("Ledgerly Software", "LS-76980", "software", 44_700, 153, 30, 130),
    ("Ledgerly Software", "LS-77105", "software", 44_700, 63, 30, None),  # overdue 33 days
    ("Allied Steel Mills", "ASM-19412", "raw_materials", 320_000, 338, 30, 310),
    ("Allied Steel Mills", "ASM-19655", "raw_materials", 640_000, 310, 30, 282),
    ("Allied Steel Mills", "ASM-19980", "raw_materials", 410_000, 245, 30, 217),
    ("Allied Steel Mills", "ASM-20230", "raw_materials", 520_000, 185, 30, 157),
    ("Allied Steel Mills", "ASM-20511", "raw_materials", 610_000, 125, 30, 97),
    ("Riverbank Logistics", "RL-5040", "shipping", 98_000, 305, 30, 280),
    ("Riverbank Logistics", "RL-5102", "shipping", 86_000, 275, 30, 250),
    ("Riverbank Logistics", "RL-5230", "shipping", 112_000, 215, 30, 190),
    ("Riverbank Logistics", "RL-5341", "shipping", 134_000, 155, 30, 130),
    ("Riverbank Logistics", "RL-5450", "shipping", 156_000, 95, 30, 70),
    ("Packright Materials", "PR-11410", "inventory", 290_000, 220, 30, 195),
    ("Packright Materials", "PR-11688", "inventory", 340_000, 100, 30, None),  # overdue 70 days
    ("Hollis & Grant Accountants", "HG-0388", "professional_services", 220_000, 250, 14, 238),
    ("Brightwork Equipment Hire", "BEH-7310", "equipment", 128_000, 160, 30, None),  # 130 days
]


def _day(today: date, days_ago: int) -> str:
    return (today - timedelta(days=days_ago)).isoformat()


def _lines(parent: str, doc_id: int, lines: list[tuple[int, int]]) -> list[dict]:
    """A document's lines, each a catalogue product at its catalogue price."""
    return [
        {
            f"{parent}_id": doc_id,
            "position": pos,
            "product_id": product_id,
            "description": CATALOG[product_id - 1][0],
            "quantity": quantity,
            "unit_price_cents": CATALOG[product_id - 1][1],
        }
        for pos, (product_id, quantity) in enumerate(lines)
    ]


def _document(today: date, doc_id: int, org_id: int, status: str, issued_ago: int) -> dict:
    made = f"{_day(today, issued_ago)}T10:00:00"
    return {
        "id": doc_id,
        "number": doc_id,
        "organization_id": org_id,
        "contact_id": 3 * org_id - 2,
        "issue_date": _day(today, issued_ago),
        "status": status,
        "notes": None,
        "created_at": made,
        "updated_at": made,
    }


def _billing(today: date) -> tuple[list[dict], ...]:
    """Quotes, invoices and bills in every status; fixed, like the catalogue."""
    quote_rows, quote_line_rows = [], []
    for i, (org_id, status, ago, valid, lines, notes) in enumerate(SAMPLE_QUOTES, start=1):
        row = _document(today, i, org_id, status, ago)
        quote_rows.append({**row, "notes": notes, "expiry_date": _day(today, ago - valid)})
        quote_line_rows += _lines("quote", i, lines)
    invoice_rows, invoice_line_rows = [], []
    for i, (org_id, quote, status, ago, due, paid, lines) in enumerate(SAMPLE_INVOICES, start=1):
        row = _document(today, i, org_id, status, ago)
        invoice_rows.append(
            {
                **row,
                "due_date": _day(today, ago - due),
                "paid_on": None if paid is None else _day(today, paid),
                "quote_id": quote,
            }
        )
        from_quote = SAMPLE_QUOTES[quote - 1][4] if quote else []
        invoice_line_rows += _lines("invoice", i, lines or from_quote)
    bill_rows = []
    for i, (supplier, number, category, cents, ago, due, paid) in enumerate(SAMPLE_BILLS, 1):
        made = f"{_day(today, ago)}T11:00:00"
        bill_rows.append(
            {
                "id": i,
                "number": number,
                "number_key": f"{' '.join(supplier.lower().split())}\n{number.lower()}",
                "supplier": supplier,
                "category": category,
                "amount_cents": cents,
                "bill_date": _day(today, ago),
                "due_date": _day(today, ago - due),
                "paid_on": None if paid is None else _day(today, paid),
                "notes": None,
                "created_at": made,
                "updated_at": made,
            }
        )
    return quote_rows, quote_line_rows, invoice_rows, invoice_line_rows, bill_rows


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


SAMPLE_COMPANY = "Ordo Sample Wholesale"
# The first start makes the sample company first, so the end-to-end tests' fixed ids hold.
SAMPLE_COMPANY_ID = 1
# In local mode, Ayşe and Sam belong to the sample company; Lale belongs to none.
LOCAL_MEMBERS = (auth.AYSE.email, auth.SAM.email)
# The tables whose rows carry their company; the lines belong to their quote or invoice.
OWN_COMPANY = (organizations, contacts, deals, activities, products, quotes, invoices, bills)


def _moved(table: Table, row: dict, offsets: dict[str, int]) -> dict:
    """The row with its id and each link moved by the offset of the table it's in or names."""
    out = dict(row)
    if out.get("id") is not None:
        out["id"] += offsets[table.name]
    for fk in table.foreign_keys:
        name, target = fk.parent.name, fk.column.table.name
        if target in offsets and out.get(name) is not None:
            out[name] += offsets[target]
    return out


def build_company(conn: Connection, company_id: int, offsets: dict[str, int] | None = None) -> None:
    """Write the sample records into one company and open its books.

    With offsets, as a one-company reset gives, every id and link is moved past the ids other
    companies' rows already have; without, they're the fixed ids from 1.
    """
    rng = random.Random(20261118)
    today = settings.today()

    def write(table: Table, rows: list[dict]) -> None:
        if table in OWN_COMPANY:
            rows = [{**row, "company_id": company_id} for row in rows]
        if offsets:
            rows = [_moved(table, row, offsets) for row in rows]
        conn.execute(insert(table), rows)

    write(organizations, _organizations(rng, today))
    contact_rows, org_contacts = _contacts(rng, today)
    write(contacts, contact_rows)
    deal_rows, history = _deals(rng, today, org_contacts)
    write(deals, deal_rows)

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
    write(activities, all_rows)
    write(products, _products(today))
    billing = _billing(today)
    for table, rows in zip(
        (quotes, quote_lines, invoices, invoice_lines, bills), billing, strict=True
    ):
        write(table, rows)
    journal.open_books(conn, company_id)


def build(conn: Connection) -> None:
    """The first start's data: the sample company with its records, and its local members."""
    now = settings.now().isoformat()
    conn.execute(
        insert(companies).values(
            id=SAMPLE_COMPANY_ID, name=SAMPLE_COMPANY, created_at=now, updated_at=now
        )
    )
    build_company(conn, SAMPLE_COMPANY_ID)
    if settings.is_local():
        conn.execute(
            insert(memberships),
            [
                {"company_id": SAMPLE_COMPANY_ID, "email_key": email, "created_at": now}
                for email in LOCAL_MEMBERS
            ],
        )


QUESTION = (
    "This replaces one company's data in Supabase project {ref} with the sample data, "
    "for everyone in it. Type the project ID to go on: "
)
WHICH = "Type the name of the company to reset: "


def _company_named(ask: Callable[[str], str]) -> Callable[[list[tuple[int, str, int]]], int | None]:
    """The reset's second question: lists the companies, and gives the one whose name is typed.
    Two companies with that name, like none, give None."""

    def choose(listing: list[tuple[int, str, int]]) -> int | None:
        print("The companies in this database:")
        for _, name, members in listing:
            print(f"  {name} ({members} {'member' if members == 1 else 'members'})")
        try:
            answer = ask(WHICH).strip().lower()
        except (EOFError, KeyboardInterrupt):
            return None
        found = [cid for cid, name, _ in listing if name.strip().lower() == answer]
        return found[0] if answer and len(found) == 1 else None

    return choose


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
        copy = db.reset(
            build, _id_typed(ask), choose=_company_named(ask), build_company=build_company
        )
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
