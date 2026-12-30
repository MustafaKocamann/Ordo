"""Every read that takes more than one query sees the data from one moment.

On Postgres each query on a plain connection sees its own moment (READ COMMITTED), so a save
that lands between two of them shows in one and not the other: the dashboard (26 Nov 2026) and
the accounting routes (21 Dec 2026) both did this. `db.read()` makes the queries agree
(`test_db.py` shows it asks Postgres for REPEATABLE READ); a `db.write()` does too, as every
writer holds the one write lock. SQLite reads from one moment anyway, so no figure can show the
bug here: this test watches the connections instead.

A route that reads can take a body too: the import's preview is a POST, and it read on a plain
connection until the review found it (27 Dec 2026). So every route with a body that answers 200
is sorted below, as one that only reads, checked like a GET, or one that doesn't, and a new one
fails until it's sorted.
"""

import re
from contextlib import contextmanager

import pytest
from sqlalchemy import event

from ordo import db
from ordo.main import app

# The query string a route needs to answer 200, or to run all its queries: search returns at
# once for an empty `q`, so without one it would pass unchecked.
QUERIES = {
    "/api/search": {"q": "a"},
    "/api/accounting/accounts/{account}/months": {"from": "2026-10", "to": "2026-11"},
    "/api/accounting/entries": {"account": "cash", "from": "2026-11-01", "to": "2026-11-30"},
    "/api/accounting/journal": {"q": "a"},
    "/api/accounting/accounts/{account}/ledger": {"on": "2026-11-30"},
    "/api/accounting/profit-and-loss": {"from": "2026-10", "to": "2026-11"},
    "/api/accounting/balance-sheet": {"on": "2026-11-30"},
    "/api/accounting/aged-balances": {"on": "2026-11-30"},
}


# The routes with a body that answer 200 and only read, with a body that runs all their queries.
READ_BODIES = {
    "/api/import/preview": {"text": "Name,Email,Organization\nMira,mira@k.example,Acme\n"},
}

# The other routes with a body that answer 200: each writes, in a db.write(), which holds the
# write lock and so has one moment, or runs no query of its own (Copilot's step and the import's
# plan go to the model).
NOT_READS = {
    ("post", "/api/local/sign-in"),
    ("put", "/api/company"),
    ("put", "/api/organizations/{org_id}"),
    ("put", "/api/contacts/{contact_id}"),
    ("put", "/api/deals/{deal_id}"),
    ("post", "/api/deals/{deal_id}/move"),
    ("put", "/api/products/{product_id}"),
    ("put", "/api/activities/{activity_id}"),
    ("patch", "/api/activities/{activity_id}/follow-up"),
    ("put", "/api/quotes/{quote_id}"),
    ("post", "/api/quotes/{quote_id}/send"),
    ("post", "/api/quotes/{quote_id}/accept"),
    ("post", "/api/quotes/{quote_id}/decline"),
    ("put", "/api/invoices/{invoice_id}"),
    ("post", "/api/invoices/{invoice_id}/send"),
    ("post", "/api/invoices/{invoice_id}/pay"),
    ("post", "/api/invoices/{invoice_id}/unpay"),
    ("put", "/api/bills/{bill_id}"),
    ("post", "/api/bills/{bill_id}/pay"),
    ("post", "/api/bills/{bill_id}/unpay"),
    ("post", "/api/copilot/step"),
    ("post", "/api/import/plan"),
}


def _body_routes() -> set[tuple[str, str]]:
    """Every route under /api with a body that answers 200, not 201, from the OpenAPI schema."""
    found = set()
    for path, operations in app.openapi()["paths"].items():
        for method in ("post", "put", "patch"):
            if path.startswith("/api") and "200" in operations.get(method, {}).get("responses", {}):
                found.add((method, path))
    return found


def _get_routes() -> list[str]:
    """Every GET route under /api, from the OpenAPI schema, which lists all of them."""
    paths = app.openapi()["paths"].items()
    return [path for path, operations in paths if path.startswith("/api") and "get" in operations]


# Every GET route under /api today. A route added or taken away changes it, so one that drops
# out of the schema can't leave the checks below green with it (REVIEW.md, the books' guard's M2).
EXPECTED_GET_ROUTES = 34

# Each record's list, for the id of the seed's last record of that kind: a record's page may run
# a query only for some records (one with links, or a paid invoice), so each is read twice.
LISTS = {
    "org_id": "/api/organizations",
    "contact_id": "/api/contacts",
    "deal_id": "/api/deals",
    "product_id": "/api/products",
    "quote_id": "/api/quotes",
    "invoice_id": "/api/invoices",
    "bill_id": "/api/bills",
}


def _url(client, path: str, which: str) -> str:
    """The route with each path parameter filled in: id 1 of each kind, or the seed's last."""

    def fill(m: re.Match) -> str:
        name = m.group(1)
        if name == "account":
            return "cash"
        if which == "first":
            return "1"
        return str(max(row["id"] for row in client.get(LISTS[name]).json()))

    return re.sub(r"\{(\w+)\}", fill, path)


def _cases() -> list[tuple[str, str]]:
    first = [(path, "first") for path in [*_get_routes(), *READ_BODIES]]
    last = [(path, "last") for path in _get_routes() if re.search(r"\{\w+_id\}", path)]
    return first + last


def test_every_get_route_is_checked():
    assert len(_get_routes()) == EXPECTED_GET_ROUTES, (
        f"{len(_get_routes())} GET routes, not {EXPECTED_GET_ROUTES}: check each new one, then "
        "change EXPECTED_GET_ROUTES"
    )
    assert set(QUERIES) <= set(_get_routes()), "a QUERIES entry names a route that isn't there"


def test_every_route_with_a_body_that_answers_200_is_sorted():
    sorted_ = {("post", path) for path in READ_BODIES} | NOT_READS
    assert _body_routes() == sorted_, (
        "sort each new route into READ_BODIES (it only reads) or NOT_READS (it writes, or runs "
        f"no query): {sorted(_body_routes() ^ sorted_)}"
    )


@pytest.mark.parametrize(("path", "which"), _cases())
def test_a_read_of_more_than_one_query_runs_in_db_read(client, monkeypatch, path, which):
    url = _url(client, path, which)
    reads, writes = [], []

    def watch(name, opened):
        original = getattr(db, name)

        @contextmanager
        def watched():
            with original() as conn:
                opened.append(conn)
                yield conn

        monkeypatch.setattr(db, name, watched)

    # A write transaction holds the write lock, so it has one moment too. Signing in writes in
    # one, and so does finding the person's company (companies.current_company).
    watch("read", reads)
    watch("write", writes)
    selects: dict[int, list] = {}

    def record(conn, _cursor, statement, *_):
        if statement.lstrip().upper().startswith("SELECT"):
            selects.setdefault(id(conn), [conn, 0])[1] += 1

    eng = db.engine()
    event.listen(eng, "before_cursor_execute", record)
    try:
        if path in READ_BODIES:
            r = client.post(path, json=READ_BODIES[path])
        else:
            r = client.get(url, params=QUERIES.get(path, {}))
    finally:
        event.remove(eng, "before_cursor_execute", record)
    assert r.status_code == 200, f"{path} must answer 200 to be checked (add its query to QUERIES)"
    # The route's own queries: everything but the write transactions (sign-in's included).
    own = [(conn, n) for conn, n in selects.values() if all(conn is not w for w in writes)]
    if path in QUERIES or path in READ_BODIES:
        assert own, (
            f"{path} ran no query with its QUERIES or READ_BODIES entry, so it wasn't checked"
        )
    if sum(n for _, n in own) > 1:
        connections = [conn for conn, _ in own]
        assert len(connections) == 1 and any(connections[0] is opened for opened in reads), (
            f"{path} ran {[n for _, n in own]} queries outside one db.read()"
        )
