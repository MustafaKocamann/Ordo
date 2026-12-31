"""Two companies, and nothing of one reaches the other, over every route the app has
(docs/specs/companies.md, Separation).

The sample company is Ayşe's; Lale sets up her own through the API with one record of each kind,
reusing the sample's names and an email where they must be unique, as they may be in each
company. The routes come from the app's OpenAPI schema, so a route added later is checked too,
or fails the first test of its kind until it's added here.
"""

import copy
import re
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from test_books_checks import the_books_hold

from conftest import as_user_id, company_rows, links_across_companies
from ordo import auth, db, seed
from ordo.billing.bills import NUMBER_TAKEN
from ordo.main import app

SAMPLE = seed.SAMPLE_COMPANY_ID
MISSING = 999_999
PARAM = re.compile(r"\{(\w+)\}")
LALES_COMPANY = "Kaya Tekstil"

# GET routes with nothing of a company in them.
NO_COMPANY_DATA = {"/api/health", "/api/copilot", "/api/stages"}

# The sample's id of the record each link field names, as the bodies and query strings call it.
LINK_KINDS = {
    "organization_id": "org_id",
    "contact_id": "contact_id",
    "deal_id": "deal_id",
    "product_id": "product_id",
    "id": "invoice_id",
}
# Fields named like links that aren't: the id the model gives each of its tool calls, and the
# entry a page of the Journal or a ledger starts after: a place in the company's own list, which
# only narrows what it already finds (the tests of both routes page past an entry added meanwhile).
NOT_LINKS = {
    ("/api/copilot/step", "messages.tool_call_id"),
    ("/api/accounting/journal", "?before_id"),
    ("/api/accounting/accounts/{account}/ledger", "?before_id"),
}
# The rest of a query string a link in it needs, so the route reads it rather than refusing.
QUERY_BASE = {"/api/accounting/journal": {"kind": "invoice"}}


def _paths() -> dict[str, dict]:
    return {p: ops for p, ops in app.openapi()["paths"].items() if p.startswith("/api")}


def _fill(path: str, ids: dict) -> str:
    return PARAM.sub(lambda m: "cash" if m.group(1) == "account" else str(ids[m.group(1)]), path)


def _no_company_id(value, where: str) -> None:
    """No response says which company a record is in."""
    if isinstance(value, dict):
        assert "company_id" not in value, f"{where} sends company_id"
        for v in value.values():
            _no_company_id(v, where)
    elif isinstance(value, list):
        for v in value:
            _no_company_id(v, where)


def _get(client, path: str, **params):
    r = client.get(path, params=params)
    assert r.status_code == 200, f"{path}: {r.status_code} {r.text}"
    _no_company_id(r.json(), path)
    return r.json()


def _ok(r, *statuses: int):
    assert r.status_code in (statuses or (200, 201, 204)), f"{r.request.url}: {r.text}"
    return r.json() if r.content else None


def _ids(rows: list[dict]) -> list[int]:
    return [row["id"] for row in rows]


# --- Two companies


def _sample_ids(ayse) -> dict:
    """The id of one sample record of each kind, and the names Lale reuses."""
    orgs = _get(ayse, "/api/organizations")
    contact = next(c for c in _get(ayse, "/api/contacts") if c["email"])
    note = next(a for a in _get(ayse, "/api/activities") if a["kind"] != "stage_change")
    products = _get(ayse, "/api/products")
    return {
        "org_id": orgs[0]["id"],
        "org_name": orgs[0]["name"],
        "contact_id": contact["id"],
        "contact_email": contact["email"],
        "deal_id": _get(ayse, "/api/deals")[0]["id"],
        "product_id": products[0]["id"],
        "product_name": products[0]["name"],
        "activity_id": note["id"],
        "quote_id": _get(ayse, "/api/quotes")[0]["id"],
        "invoice_id": _get(ayse, "/api/invoices")[0]["id"],
        "bill_id": _get(ayse, "/api/bills")[0]["id"],
        "member_id": _get(ayse, "/api/company/members")[0]["id"],
    }


def bodies(ids: dict, sample: dict) -> dict[str, dict]:
    """A valid body for each route that takes one, by its path, with Lale's ids."""
    line = {
        "product_id": ids.get("product_id"),
        "description": "Cloth",
        "quantity": 2,
        "unit_price_cents": 2500,
    }
    customer = {"organization_id": ids.get("org_id"), "contact_id": ids.get("contact_id")}
    document = {**customer, "issue_date": "2026-11-18", "lines": [line]}
    org = {"name": sample["org_name"], "industry": "Textiles"}
    contact = {
        "name": "Deniz Kaya",
        "email": sample["contact_email"],
        "organization_id": ids.get("org_id"),
    }
    deal = {
        "name": "Kaya order",
        **customer,
        "stage": "new",
        "value_cents": 50000,
        "probability": 10,
        "close_date": "2026-12-01",
    }
    product = {"name": sample["product_name"], "unit_price_cents": 2500}
    activity = {
        "kind": "note",
        "description": "Called Kaya",
        "happened_at": "2026-11-17T09:00",
        "contact_id": ids.get("contact_id"),
        "deal_id": ids.get("deal_id"),
        "follow_up_date": "2026-11-20",
    }
    quote = {**document, "expiry_date": "2026-12-18"}
    invoice = {**document, "due_date": "2026-12-18"}
    bill = {
        "number": "K-1",
        "supplier": "Kaya İplik",
        "category": "raw_materials",
        "amount_cents": 3000,
        "bill_date": "2026-11-10",
        "due_date": "2026-12-10",
    }
    return {
        "/api/company": {"name": LALES_COMPANY},
        "/api/company/members": {"email": "new.person@ordo.example"},
        "/api/organizations": org,
        "/api/organizations/{org_id}": org,
        "/api/contacts": contact,
        "/api/contacts/{contact_id}": contact,
        "/api/deals": deal,
        "/api/deals/{deal_id}": deal,
        "/api/deals/{deal_id}/move": {"stage": "qualified", "index": 0},
        "/api/products": product,
        "/api/products/{product_id}": product,
        "/api/activities": activity,
        "/api/activities/{activity_id}": activity,
        "/api/activities/{activity_id}/follow-up": {"done": True},
        "/api/quotes": quote,
        "/api/quotes/{quote_id}": quote,
        "/api/invoices": invoice,
        "/api/invoices/{invoice_id}": invoice,
        "/api/bills": bill,
        "/api/bills/{bill_id}": bill,
    }


def _lales_world(lale, sample: dict) -> dict:
    """Lale's company, with one record of each kind: a draft quote, an invoice sent and paid, a
    draft invoice, and a bill paid."""
    ids: dict = {}

    def add(key: str, path: str) -> int:
        ids[key] = _ok(lale.post(path, json=bodies(ids, sample)[path]), 201)["id"]
        return ids[key]

    _ok(lale.post("/api/company", json={"name": LALES_COMPANY}), 201)
    for key, path in (
        ("org_id", "/api/organizations"),
        ("contact_id", "/api/contacts"),
        ("deal_id", "/api/deals"),
        ("product_id", "/api/products"),
        ("activity_id", "/api/activities"),
        ("quote_id", "/api/quotes"),
        ("invoice_id", "/api/invoices"),
        ("draft_invoice_id", "/api/invoices"),
        ("bill_id", "/api/bills"),
    ):
        add(key, path)
    _ok(lale.post(f"/api/invoices/{ids['invoice_id']}/send"))
    _ok(lale.post(f"/api/invoices/{ids['invoice_id']}/pay"))
    _ok(lale.post(f"/api/bills/{ids['bill_id']}/pay"))
    ids["member_id"] = _get(lale, "/api/company/members")[0]["id"]
    return ids


def _two_companies():
    db.rebuild(db.engine(), seed.build)
    auth.forget_users()
    with TestClient(app) as ayse, TestClient(app) as lale:
        as_user_id(ayse, auth.AYSE.id)
        as_user_id(lale, auth.LALE.id)
        sample = _sample_ids(ayse)
        ids = _lales_world(lale, sample)
        yield SimpleNamespace(ayse=ayse, lale=lale, sample=sample, ids=ids)


@pytest.fixture(scope="module")
def two():
    """Both companies, built once for the reads, writes and links below, which change nothing
    when they pass: each checks that the sample company's rows didn't move."""
    yield from _two_companies()


@pytest.fixture
def fresh_two():
    yield from _two_companies()


def _sample_rows():
    with db.engine().connect() as conn:
        return company_rows(conn, SAMPLE)


def _all_rows():
    with db.engine().connect() as conn:
        return company_rows(conn, SAMPLE), company_rows(conn, 2)


# --- Reads


def test_the_journal_entry_filter_finds_nothing_of_the_other_company(two):
    """?entry= takes an entry's id, as a link does, so it is tried with the other company's."""
    path = "/api/accounting/journal"
    ayse_entry = _get(two.ayse, path)["entries"][0]["id"]
    lale_entry = _get(two.lale, path)["entries"][0]["id"]
    assert ayse_entry != lale_entry
    assert _get(two.lale, path, entry=ayse_entry) == {"total": 0, "entries": []}
    assert _get(two.ayse, path, entry=lale_entry) == {"total": 0, "entries": []}
    assert _get(two.ayse, path, entry=ayse_entry)["total"] == 1


def _check_lists(t) -> None:
    for path, key in (
        ("/api/organizations", "org_id"),
        ("/api/contacts", "contact_id"),
        ("/api/deals", "deal_id"),
        ("/api/products", "product_id"),
        ("/api/activities", "activity_id"),
        ("/api/quotes", "quote_id"),
        ("/api/bills", "bill_id"),
    ):
        assert _ids(_get(t.lale, path)) == [t.ids[key]], path


def _invoices(t) -> None:
    rows = _get(t.lale, "/api/invoices")
    assert sorted(_ids(rows)) == sorted([t.ids["invoice_id"], t.ids["draft_invoice_id"]])
    # Each company numbers its own from 1.
    assert sorted(r["number"] for r in rows) == [1, 2]
    assert [q["number"] for q in _get(t.lale, "/api/quotes")] == [1]


def _activities(t) -> None:
    assert _ids(_get(t.lale, "/api/activities")) == [t.ids["activity_id"]]
    for key in ("contact_id", "deal_id"):
        assert _get(t.lale, "/api/activities", **{key: t.sample[key]}) == []
    assert _ids(_get(t.lale, "/api/activities", deal_id=t.ids["deal_id"])) == [t.ids["activity_id"]]


def _dashboard(t) -> None:
    d = _get(t.lale, "/api/dashboard")
    assert (d["open"]["count"], d["open"]["value_cents"]) == (1, 50000)
    assert d["revenue_won_cents"] == 0
    assert [a["description"] for a in d["recent"]] == ["Called Kaya"]
    assert _ids(d["follow_ups"]["upcoming"]) == [t.ids["activity_id"]]
    assert d["overdue_count"] == 0


def _search(t) -> None:
    found = _get(t.lale, "/api/search", q=t.sample["org_name"])
    assert _ids(found["organizations"]) == [t.ids["org_id"]]
    assert set(_ids(found["contacts"])) <= {t.ids["contact_id"]}
    assert set(_ids(found["deals"])) <= {t.ids["deal_id"]}
    assert _ids(_get(t.lale, "/api/search", q="Deniz")["contacts"]) == [t.ids["contact_id"]]


# Lale's books: an invoice of $50 sent and paid, and a bill of $30 paid.
LALES_BALANCES = {"cash": 2000, "revenue": -5000, "expense_raw_materials": 3000}


def _accounts(t) -> None:
    balances = {a["account"]: a["balance_cents"] for a in _get(t.lale, "/api/accounting/accounts")}
    assert {k: v for k, v in balances.items() if v} == LALES_BALANCES


def _months(t) -> None:
    months = _get(
        t.lale, "/api/accounting/accounts/cash/months", **{"from": "2026-11", "to": "2026-11"}
    )
    assert months == [{"month": "2026-11", "debit_cents": 5000, "credit_cents": 3000}]


def _ledger(t) -> None:
    ledger = _get(t.lale, "/api/accounting/accounts/cash/ledger", on="2026-11-30")
    assert (ledger["balance_cents"], ledger["total"]) == (2000, 2)
    assert ledger["months"][-1]["balance_cents"] == 2000
    assert ledger["months"][-2]["balance_cents"] == 0


def _profit_loss(t) -> None:
    months = _get(t.lale, "/api/accounting/profit-and-loss", **{"from": "2026-10", "to": "2026-11"})
    assert [m["revenue_cents"] for m in months] == [0, 5000]
    assert {k: v for k, v in months[1]["expenses"].items() if v} == {"raw_materials": 3000}
    assert not any(months[0]["expenses"].values())


def _balance_sheet(t) -> None:
    days = _get(t.lale, "/api/accounting/balance-sheet", on="2026-11-30")["days"]
    assert days[-1] == {
        "day": "2026-11-30",
        "cash_cents": 2000,
        "receivable_cents": 0,
        "payable_cents": 0,
        "tax_payable_cents": 0,
        "owners_equity_cents": 0,
        "profit_cents": 2000,
    }
    assert not any(v for d in days[:-1] for k, v in d.items() if k != "day")


def _aged_balances(t) -> None:
    # Lale's bill was owed the day before she paid it; her invoice was issued and paid today.
    before = _get(t.lale, "/api/accounting/aged-balances", on="2026-11-17")
    assert before["receivable"]["rows"] == []
    assert [(r["name"], r["total_cents"]) for r in before["payable"]["rows"]] == [
        ("Kaya İplik", 3000)
    ]
    assert [d["id"] for d in before["payable"]["rows"][0]["documents"]] == [t.ids["bill_id"]]
    today = _get(t.lale, "/api/accounting/aged-balances")
    assert today["receivable"]["rows"] == today["payable"]["rows"] == []


def _lales_sources(t) -> set[tuple[str, int]]:
    return {("invoice", t.ids["invoice_id"]), ("bill", t.ids["bill_id"])}


def _entries(t) -> None:
    rows = _get(
        t.lale,
        "/api/accounting/entries",
        account="cash",
        **{"from": "2026-11-01", "to": "2026-11-30"},
    )
    assert len(rows) == 2
    assert {(e["source"]["kind"], e["source"]["id"]) for e in rows} == _lales_sources(t)


def _journal(t) -> None:
    page = _get(t.lale, "/api/accounting/journal")
    assert page["total"] == 4
    assert {(e["source"]["kind"], e["source"]["id"]) for e in page["entries"]} == _lales_sources(t)
    assert all(e["source"]["exists"] for e in page["entries"])
    theirs = {"kind": "invoice", "id": t.sample["invoice_id"]}
    assert _get(t.lale, "/api/accounting/journal", **theirs)["total"] == 0


READS = {
    "/api/company": lambda t: _get(t.lale, "/api/company")["company"]["name"] == LALES_COMPANY,
    "/api/company/members": lambda t: (
        [m["email"] for m in _get(t.lale, "/api/company/members")] == ["lale@ordo.local"]
    ),
    "/api/organizations": _check_lists,
    "/api/organizations/industries": lambda t: (
        _get(t.lale, "/api/organizations/industries") == ["Textiles"]
    ),
    "/api/contacts": _check_lists,
    "/api/deals": _check_lists,
    "/api/products": _check_lists,
    "/api/activities": _activities,
    "/api/dashboard": _dashboard,
    "/api/search": _search,
    "/api/quotes": _invoices,
    "/api/invoices": _invoices,
    "/api/bills": _check_lists,
    "/api/accounting/accounts": _accounts,
    "/api/accounting/accounts/{account}/months": _months,
    "/api/accounting/accounts/{account}/ledger": _ledger,
    "/api/accounting/entries": _entries,
    "/api/accounting/journal": _journal,
    "/api/accounting/profit-and-loss": _profit_loss,
    "/api/accounting/balance-sheet": _balance_sheet,
    "/api/accounting/aged-balances": _aged_balances,
}


def _get_routes() -> list[str]:
    return [p for p, ops in _paths().items() if "get" in ops]


def _by_id(path: str) -> bool:
    return any(name != "account" for name in PARAM.findall(path))


def test_every_get_route_is_checked():
    unchecked = [
        p for p in _get_routes() if p not in READS and p not in NO_COMPANY_DATA and not _by_id(p)
    ]
    assert not unchecked, f"add these to READS: {unchecked}"
    assert not set(READS) - set(_get_routes()), "READS names a route that isn't there"


@pytest.mark.parametrize("path", sorted(READS))
def test_a_list_or_figure_holds_only_the_company_s_own(two, path):
    result = READS[path](two)
    assert result is None or result is True, path


@pytest.mark.parametrize("path", [p for p in _get_routes() if _by_id(p)])
def test_a_record_of_another_company_is_404_both_ways(two, path):
    for client, theirs, own in ((two.lale, two.sample, two.ids), (two.ayse, two.ids, two.sample)):
        r = client.get(_fill(path, theirs))
        assert r.status_code == 404, f"{path}: {r.status_code} {r.text}"
        assert r.json()["error"]["code"] == "not_found"
        _get(client, _fill(path, own))


def test_the_sample_company_sees_none_of_lale_s(two):
    for path, key in (
        ("/api/organizations", "org_id"),
        ("/api/contacts", "contact_id"),
        ("/api/deals", "deal_id"),
        ("/api/products", "product_id"),
        ("/api/activities", "activity_id"),
        ("/api/quotes", "quote_id"),
        ("/api/invoices", "invoice_id"),
        ("/api/bills", "bill_id"),
    ):
        assert two.ids[key] not in _ids(_get(two.ayse, path)), path
    assert LALES_COMPANY not in str(_get(two.ayse, "/api/company"))
    emails = [m["email"] for m in _get(two.ayse, "/api/company/members")]
    assert "lale@ordo.local" not in emails
    journal = _get(two.ayse, "/api/accounting/journal", limit=100)
    lales = _lales_sources(two)
    assert not [e for e in journal["entries"] if (e["source"]["kind"], e["source"]["id"]) in lales]
    # Lale's $50 and $30 are in November: the sample's figures still add up to its own balances.
    balances = {
        a["account"]: a["balance_cents"] for a in _get(two.ayse, "/api/accounting/accounts")
    }
    months = _get(
        two.ayse, "/api/accounting/profit-and-loss", **{"from": "2016-12", "to": "2026-11"}
    )
    assert sum(m["revenue_cents"] for m in months) == -balances["revenue"]
    spent = sum(m["expenses"]["raw_materials"] for m in months)
    assert spent == balances["expense_raw_materials"]
    today = _get(two.ayse, "/api/accounting/balance-sheet")["days"][-1]
    assert today["cash_cents"] == balances["cash"]
    aged = _get(two.ayse, "/api/accounting/aged-balances", on="2026-11-17")
    assert aged["receivable"]["totals"]["total_cents"] == balances["receivable"]
    owed = [d["id"] for r in aged["payable"]["rows"] for d in r["documents"]]
    assert two.ids["bill_id"] not in owed
    assert today["profit_cents"] == -sum(
        v for k, v in balances.items() if k == "revenue" or k.startswith("expense_")
    )


# --- Writes


def _write_routes() -> list[tuple[str, str]]:
    return [
        (method.upper(), path)
        for path, ops in _paths().items()
        for method in ops
        if method in ("post", "put", "patch", "delete") and _by_id(path)
    ]


def test_the_write_routes_are_found():
    assert len(_write_routes()) > 25


@pytest.mark.parametrize(("method", "path"), _write_routes())
def test_a_write_to_another_company_s_record_is_404(two, method, path):
    before = _sample_rows()
    body = bodies(two.ids, two.sample).get(path)
    r = two.lale.request(method, _fill(path, two.sample), json=body)
    assert r.status_code == 404, f"{method} {path}: {r.status_code} {r.text}"
    assert _sample_rows() == before


def _lales_rows():
    with db.engine().connect() as conn:
        return company_rows(conn, 2)


@pytest.mark.parametrize(("method", "path"), _write_routes())
def test_a_write_to_lale_s_record_is_404_for_the_sample_company(two, method, path):
    # The other way round, with a body linking the sample company's own records.
    before = _lales_rows()
    body = bodies(two.sample, two.sample).get(path)
    r = two.ayse.request(method, _fill(path, two.ids), json=body)
    assert r.status_code == 404, f"{method} {path}: {r.status_code} {r.text}"
    assert _lales_rows() == before


# --- Links


def _schema(ref_or_schema: dict) -> dict:
    ref = ref_or_schema.get("$ref")
    if ref is None:
        return ref_or_schema
    return app.openapi()["components"]["schemas"][ref.rsplit("/", 1)[-1]]


def _id_fields(schema: dict, prefix: str = "") -> list[str]:
    """The fields named *_id in a body's schema, those in its lists of lines included."""
    out = []
    for name, prop in _schema(schema).get("properties", {}).items():
        options = prop.get("anyOf", [prop])
        if name.endswith("_id"):
            out.append(prefix + name)
        for option in options:
            if option.get("type") == "array" and "items" in option:
                out += _id_fields(option["items"], f"{prefix}{name}.")
    return out


def _link_fields() -> list[tuple[str, str, str]]:
    """(method, path, field) for every id a body or query string links to; a query string's
    field starts with ?."""
    found = []
    for path, ops in _paths().items():
        for method, op in ops.items():
            body = op.get("requestBody", {}).get("content", {}).get("application/json")
            if body:
                fields = _id_fields(body["schema"])
                found += [(method.upper(), path, f) for f in fields if (path, f) not in NOT_LINKS]
            for param in op.get("parameters", []):
                name = param["name"]
                is_id = name.endswith("_id") or name == "id"
                if param["in"] == "query" and is_id and (path, f"?{name}") not in NOT_LINKS:
                    found.append((method.upper(), path, f"?{name}"))
    return found


def test_the_link_fields_are_found():
    fields = {f for _, _, f in _link_fields()}
    assert {"organization_id", "contact_id", "deal_id", "lines.product_id", "?id"} <= fields
    assert len(_link_fields()) >= 20


def _send(t, method: str, path: str, field: str, value: int):
    own = {**t.ids, "invoice_id": t.ids["draft_invoice_id"]}
    url = _fill(path, own)
    if field.startswith("?"):
        params = {**QUERY_BASE.get(path, {}), field[1:]: value}
        return t.lale.request(method, url, params=params)
    body = copy.deepcopy(bodies(t.ids, t.sample)[path])
    if field.startswith("lines."):
        body["lines"][0][field.removeprefix("lines.")] = value
    else:
        body[field] = value
    return t.lale.request(method, url, json=body)


@pytest.mark.parametrize(("method", "path", "field"), _link_fields())
def test_a_link_to_another_company_s_record_is_answered_as_a_missing_one(two, method, path, field):
    before = _all_rows()
    theirs = two.sample[LINK_KINDS[field.lstrip("?").rsplit(".", 1)[-1]]]
    other = _send(two, method, path, field, theirs)
    missing = _send(two, method, path, field, MISSING)
    assert (other.status_code, other.json()) == (missing.status_code, missing.json())
    if not field.startswith("?"):
        assert other.status_code == 422, f"{method} {path} {field}: {other.text}"
    assert _all_rows() == before


# --- Nothing else moves (last: it builds its own two companies)


def test_lale_s_every_write_leaves_the_sample_company_as_it_was(fresh_two):
    t, ids = fresh_two, fresh_two.ids
    before = _sample_rows()
    lale = t.lale
    b = bodies(ids, t.sample)

    def act(method: str, path: str, *statuses: int):
        url = _fill(path, ids)
        return _ok(lale.request(method, url, json=b.get(path)), *statuses)

    for path in (
        "/api/company",
        "/api/organizations/{org_id}",
        "/api/contacts/{contact_id}",
        "/api/deals/{deal_id}",
        "/api/products/{product_id}",
        "/api/activities/{activity_id}",
        "/api/quotes/{quote_id}",
        "/api/invoices/{invoice_id}",
        "/api/bills/{bill_id}",
    ):
        method = "PUT"
        if path == "/api/invoices/{invoice_id}":
            ids["invoice_id"], paid = ids["draft_invoice_id"], ids["invoice_id"]
            act(method, path)
            ids["invoice_id"] = paid
        else:
            act(method, path)
    another_deal = _ok(lale.post("/api/deals", json=b["/api/deals"]), 201)["id"]
    act("POST", "/api/deals/{deal_id}/move")
    act("PATCH", "/api/activities/{activity_id}/follow-up")
    for step in ("send", "accept", "invoice", "copy"):
        act("POST", f"/api/quotes/{{quote_id}}/{step}")
    for step in ("unpay", "pay", "copy"):
        act("POST", f"/api/invoices/{{invoice_id}}/{step}")
    for step in ("unpay", "pay"):
        act("POST", f"/api/bills/{{bill_id}}/{step}")
    member = _ok(lale.post("/api/company/members", json=b["/api/company/members"]), 201)
    _ok(lale.delete(f"/api/company/members/{member['id']}"))
    ids["deal_id"] = another_deal
    for path in (
        "/api/deals/{deal_id}",
        "/api/activities/{activity_id}",
        "/api/invoices/{invoice_id}",
        "/api/bills/{bill_id}",
        "/api/quotes/{quote_id}",
        "/api/products/{product_id}",
        "/api/contacts/{contact_id}",
        "/api/organizations/{org_id}",
    ):
        act("DELETE", path)
    assert _sample_rows() == before
    the_books_hold()
    with db.engine().connect() as conn:
        assert links_across_companies(conn) == []


def test_two_companies_can_each_have_the_same_supplier_s_bill(fresh_two):
    # Lale has bill K-1 from Kaya İplik: the sample company may have one too, but only one.
    bill = bodies(fresh_two.ids, fresh_two.sample)["/api/bills"]
    _ok(fresh_two.ayse.post("/api/bills", json=bill), 201)
    again = fresh_two.ayse.post("/api/bills", json=bill)
    assert again.status_code == 409
    assert again.json()["error"]["fields"] == {"number": NUMBER_TAKEN}


def test_the_sample_data_links_stay_inside_its_company(client):
    with db.engine().connect() as conn:
        assert links_across_companies(conn) == []
