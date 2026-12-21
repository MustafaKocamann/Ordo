"""Every read that takes more than one query sees the data from one moment.

On Postgres each query on a plain connection sees its own moment (READ COMMITTED), so a save
that lands between two of them shows in one and not the other: the dashboard (26 Nov 2026) and
the accounting routes (21 Dec 2026) both did this. Only `db.read()` makes the queries agree
(`test_db.py` shows it asks Postgres for REPEATABLE READ). SQLite reads from one moment anyway,
so no figure can show the bug here: this test watches the connections instead.
"""

import re
from contextlib import contextmanager

import pytest
from sqlalchemy import event

from ordo import db
from ordo.main import app

# The query string a route needs to answer 200, for the routes that need one.
QUERIES = {
    "/api/accounting/accounts/{account}/months": {"from": "2026-10", "to": "2026-11"},
    "/api/accounting/entries": {"account": "cash", "from": "2026-11-01", "to": "2026-11-30"},
}


def _get_routes() -> list[str]:
    """Every GET route under /api, from the OpenAPI schema, which lists all of them."""
    paths = app.openapi()["paths"].items()
    return [path for path, operations in paths if path.startswith("/api") and "get" in operations]


def _url(path: str) -> str:
    """The route with each path parameter filled in: the seed has a record with id 1 of each kind."""
    return re.sub(r"\{(\w+)\}", lambda m: "cash" if m.group(1) == "account" else "1", path)


def test_every_get_route_is_checked():
    assert len(_get_routes()) > 20


@pytest.mark.parametrize("path", _get_routes())
def test_a_read_of_more_than_one_query_runs_in_db_read(client, monkeypatch, path):
    reads, writes = [], []

    def watch(name, opened):
        original = getattr(db, name)

        @contextmanager
        def watched():
            with original() as conn:
                opened.append(conn)
                yield conn

        monkeypatch.setattr(db, name, watched)

    # A write transaction holds the write lock, so it has one moment too; signing in writes in one.
    watch("read", reads)
    watch("write", writes)
    selects: dict[int, list] = {}

    def record(conn, _cursor, statement, *_):
        if statement.lstrip().upper().startswith("SELECT"):
            selects.setdefault(id(conn), [conn, 0])[1] += 1

    eng = db.engine()
    event.listen(eng, "before_cursor_execute", record)
    try:
        r = client.get(_url(path), params=QUERIES.get(path, {}))
    finally:
        event.remove(eng, "before_cursor_execute", record)
    assert r.status_code == 200, f"{path} must answer 200 to be checked (add its query to QUERIES)"
    watched = reads + writes
    plain = [n for conn, n in selects.values() if n > 1 and all(conn is not x for x in watched)]
    assert not plain, f"{path} ran {plain} queries on a connection outside db.read()"
