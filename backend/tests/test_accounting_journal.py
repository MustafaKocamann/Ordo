from sqlalchemy import event

from conftest import TODAY
from ordo import db
from ordo.accounting import journal

JOURNAL = "/api/accounting/journal"
BILL = {
    "number": "ASM-1001",
    "supplier": "Allied Steel Mills",
    "category": "rent",
    "amount_cents": 125_050,
    "bill_date": "2026-11-10",
    "due_date": "2026-12-10",
    "notes": None,
}
ENTRY_KEYS = {"id", "entry_date", "event", "reverses_id", "created_at", "created_by", "lines"}


def read(client, **params) -> dict:
    r = client.get(JOURNAL, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def everything(client) -> list[dict]:
    """Every entry, newest first, page by page (the route's limit is at most 100)."""
    entries: list[dict] = []
    while True:
        page = read(client, limit=100, offset=len(entries))
        entries += page["entries"]
        if not page["entries"] or len(entries) >= page["total"]:
            return entries


def add_bill(client, **changes) -> dict:
    r = client.post("/api/bills", json={**BILL, **changes})
    assert r.status_code == 201, r.text
    return r.json()


def paid_invoice(client) -> dict:
    org = client.post("/api/organizations", json={"name": "Acme Supply"}).json()["id"]
    line = {"description": "Steel shelving", "quantity": 2, "unit_price_cents": 18_900}
    body = {"organization_id": org, "issue_date": TODAY, "due_date": "2026-12-18", "lines": [line]}
    invoice = client.post("/api/invoices", json=body).json()
    for step in ("send", "pay"):
        assert client.post(f"/api/invoices/{invoice['id']}/{step}").status_code == 200
    return invoice


def test_the_journal_lists_every_entry_newest_first(client):
    page = read(client)
    assert page["total"] == 141
    entries = page["entries"]
    assert len(entries) == 50
    keys = [(e["entry_date"], e["id"]) for e in everything(client)]
    assert keys == sorted(keys, reverse=True)
    assert all(set(e) == ENTRY_KEYS | {"source"} for e in entries)
    assert all(set(e["source"]) == {"kind", "id", "label", "exists"} for e in entries)


def test_an_account_filter_keeps_entries_with_a_line_on_it_and_all_their_lines(client):
    entries = read(client, account="cash", limit=100)["entries"]
    assert entries
    for e in entries:
        accounts = [line["account"] for line in e["lines"]]
        assert "cash" in accounts and len(accounts) == 2
    every = everything(client)
    on_cash = [e["id"] for e in every if any(ln["account"] == "cash" for ln in e["lines"])]
    assert [e["id"] for e in entries] == on_cash


def test_revenue_and_expenses_keeps_what_profit_adds_up_and_no_payment(empty_client):
    """The Balance sheet's Profit to date links here: Revenue and the ten expense accounts."""
    invoice = paid_invoice(empty_client)
    bill = add_bill(empty_client)
    assert empty_client.post(f"/api/bills/{bill['id']}/pay").status_code == 200
    changed = {**BILL, "amount_cents": 99_000}
    assert empty_client.put(f"/api/bills/{bill['id']}", json=changed).status_code == 200
    kept = read(empty_client, account="revenue_and_expenses")["entries"]
    # The change reversed the bill's entry and wrote a new one; its payments move too, and stay out.
    assert sorted(e["event"] for e in kept) == [
        "bill_added",
        "bill_added",
        "bill_added_reversed",
        "invoice_issued",
    ]
    assert all(e["source"]["id"] in (invoice["id"], bill["id"]) for e in kept)
    every = everything(empty_client)
    profit = [
        e["id"]
        for e in every
        if any(
            ln["account"] == "revenue" or ln["account"].startswith("expense_") for ln in e["lines"]
        )
    ]
    assert [e["id"] for e in kept] == profit
    # With `to`, and with a search, as any account.
    before = read(empty_client, account="revenue_and_expenses", to="2026-11-09")
    assert before["total"] == 0
    found = read(empty_client, account="revenue_and_expenses", q="allied")
    assert {e["event"] for e in found["entries"]} == {"bill_added", "bill_added_reversed"}


def test_revenue_and_expenses_is_the_journal_s_own(client):
    """Only the Journal takes the group; every other route takes the chart's sixteen."""
    for path, params in (
        ("/api/accounting/accounts/revenue_and_expenses/ledger", {}),
        (
            "/api/accounting/accounts/revenue_and_expenses/months",
            {"from": "2026-10", "to": "2026-11"},
        ),
        (
            "/api/accounting/entries",
            {"account": "revenue_and_expenses", "from": "2026-11-01", "to": "2026-11-30"},
        ),
    ):
        r = client.get(path, params=params)
        assert r.status_code == 404, path
        assert r.json()["error"]["message"] == "This account doesn't exist."


def test_dates_are_inclusive_and_either_may_be_left_out(client):
    every = everything(client)
    day = "2026-10-24"
    on_the_day = [e["id"] for e in every if e["entry_date"] == day]
    assert len(on_the_day) == 2
    assert [e["id"] for e in read(client, **{"from": day, "to": day})["entries"]] == on_the_day
    since = read(client, **{"from": day}, limit=100)
    assert [e["id"] for e in since["entries"]] == [e["id"] for e in every if e["entry_date"] >= day]
    until = read(client, to=day)
    assert until["total"] == len([e for e in every if e["entry_date"] <= day])
    assert all(e["entry_date"] <= day for e in until["entries"])


def test_a_source_filter_gives_one_documents_entries(empty_client):
    invoice = paid_invoice(empty_client)
    other = add_bill(empty_client, number="ASM-1002")
    page = read(empty_client, kind="invoice", id=invoice["id"])
    assert page["total"] == 2
    assert [e["event"] for e in page["entries"]] == ["invoice_paid", "invoice_issued"]
    assert all(e["source"]["exists"] for e in page["entries"])

    bill = add_bill(empty_client)
    assert empty_client.delete(f"/api/bills/{bill['id']}").status_code == 204
    gone = read(empty_client, kind="bill", id=bill["id"])["entries"]
    assert [e["event"] for e in gone] == ["bill_added_reversed", "bill_added"]
    assert all(not e["source"]["exists"] for e in gone)
    assert gone[0]["reverses_id"] == gone[1]["id"]
    others = read(empty_client, kind="bill", id=other["id"])["entries"]
    assert [(e["event"], e["source"]["id"]) for e in others] == [("bill_added", other["id"])]


def test_search_finds_a_label_ignoring_case_and_turkish_letters(empty_client):
    celik = add_bill(empty_client, supplier="Çelik Döküm", number="CD-77")
    izmir = add_bill(empty_client, supplier="İzmir Işık", number="IZ-1")
    add_bill(empty_client)
    found = read(empty_client, q="celik")
    assert found["total"] == 1
    assert found["entries"][0]["source"]["id"] == celik["id"]
    assert [e["source"]["id"] for e in read(empty_client, q="IZMIR ISIK")["entries"]] == [
        izmir["id"]
    ]
    assert read(empty_client, q="  döküm cd-77 ")["total"] == 1


def test_search_finds_a_document_number(client):
    found = read(client, q="inv-0001")["entries"]
    assert found
    assert {e["source"]["label"] for e in found} == {"INV-0001"}


def test_search_also_finds_the_events_the_page_names(client):
    every = everything(client)
    paid = [e["id"] for e in every if e["event"] == "invoice_paid"]
    assert paid
    page = read(client, q="received", events="invoice_paid", limit=100)
    assert [e["id"] for e in page["entries"]] == paid
    both = read(client, q="riverbank", events="invoice_paid,bill_paid", limit=100)
    expected = [
        e["id"]
        for e in every
        if e["event"] in ("invoice_paid", "bill_paid") or "Riverbank" in e["source"]["label"]
    ]
    assert [e["id"] for e in both["entries"]] == expected
    # Without a search, the events the page names filter nothing.
    assert read(client, events="invoice_paid")["total"] == 141


def test_a_page_is_limit_entries_and_total_counts_them_all(client):
    every = everything(client)
    page = read(client, limit=5, offset=5)
    assert page["total"] == 141
    assert [e["id"] for e in page["entries"]] == [e["id"] for e in every[5:10]]
    past = read(client, offset=200)
    assert past == {"total": 141, "entries": []}
    # A search pages the matches, not the entries: the second match is on the second page.
    riverbank = [e["id"] for e in every if "Riverbank" in e["source"]["label"]]
    assert len(riverbank) == 13
    second = read(client, q="riverbank", limit=1, offset=1)
    assert second["total"] == 13
    assert [e["id"] for e in second["entries"]] == riverbank[1:2]


def cursor(entry: dict) -> dict:
    """The parameters that ask for the entries after this one."""
    return {"before_date": entry["entry_date"], "before_id": entry["id"]}


def post_entry(entry_date: str, n: int) -> int:
    """A bill's entry dated entry_date, as a teammate's change would add one."""
    with db.write() as conn:
        entry_id = journal.post(
            conn,
            entry_date=entry_date,
            event="bill_added",
            source=journal.Source("bill", 900 + n, f"Extra Supplies X-{n}", 1),
            lines=[("expense_other", 100, 0), ("payable", 0, 100)],
            user_id=None,
        )
    assert entry_id is not None  # a zero amount writes nothing
    return entry_id


def test_a_page_after_a_cursor_follows_the_last_entry_whatever_was_added(client):
    every = everything(client)
    first = read(client, limit=5)["entries"]
    # Newest of all, and dated the day of the first one (the larger id sorts first): both land
    # inside what is loaded, so an offset of 5 would repeat the fifth entry.
    post_entry("2099-01-01", 1)
    post_entry(first[0]["entry_date"], 2)
    page = read(client, limit=5, **cursor(first[-1]))
    assert [e["id"] for e in page["entries"]] == [e["id"] for e in every[5:10]]
    assert page["total"] == 143  # the cursor only moves where the page starts


def test_entries_of_one_date_are_split_by_id_at_a_cursor(client):
    a, b, c = (post_entry("2099-06-01", n) for n in (1, 2, 3))
    assert a < b < c
    assert [
        e["id"]
        for e in read(client, limit=2, **cursor({"entry_date": "2099-06-01", "id": c}))["entries"]
    ] == [b, a]
    assert (
        read(client, limit=1, **cursor({"entry_date": "2099-06-01", "id": b}))["entries"][0]["id"]
        == a
    )


def test_a_cursor_pages_a_search_as_well(client):
    every = everything(client)
    riverbank = [e for e in every if "Riverbank" in e["source"]["label"]]
    page = read(client, q="riverbank", limit=5, **cursor(riverbank[4]))
    assert page["total"] == 13
    assert [e["id"] for e in page["entries"]] == [e["id"] for e in riverbank[5:10]]


def test_a_cursor_needs_both_its_fields(client):
    def fields(**params) -> dict:
        r = client.get(JOURNAL, params=params)
        assert r.status_code == 422, r.text
        return r.json()["error"]["fields"]

    assert fields(before_date="2026-05-01") == {"before_id": "This value isn't valid"}
    assert fields(before_id=3) == {"before_date": "This value isn't valid"}
    assert fields(before_date="x", before_id=3) == {"before_date": "Choose a date"}
    assert fields(before_date="2026-05-01", before_id="x") == {
        "before_id": "This value isn't valid"
    }


def test_the_entry_filter_keeps_one_entry(client):
    target = everything(client)[7]
    page = read(client, entry=target["id"])
    assert page["total"] == 1
    assert [e["id"] for e in page["entries"]] == [target["id"]]
    assert read(client, entry=999_999) == {"total": 0, "entries": []}


def test_the_entry_filter_still_applies_the_other_filters(client):
    bill_entry = next(e for e in everything(client) if e["event"] == "bill_added")
    assert read(client, entry=bill_entry["id"], account="payable")["total"] == 1
    assert read(client, entry=bill_entry["id"], account="receivable")["total"] == 0


def test_a_bad_entry_is_refused(client):
    for bad in (0, -1, "x"):
        r = client.get(JOURNAL, params={"entry": bad})
        assert r.status_code == 422, r.text
        assert r.json()["error"]["fields"] == {"entry": "This value isn't valid"}


def count_selects(client, **params) -> int:
    count = 0

    def record(_conn, _cursor, statement, *_):
        nonlocal count
        if statement.lstrip().upper().startswith("SELECT"):
            count += 1

    eng = db.engine()
    event.listen(eng, "before_cursor_execute", record)
    try:
        read(client, **params)
    finally:
        event.remove(eng, "before_cursor_execute", record)
    return count


def test_the_queries_dont_grow_with_the_entries(client):
    read(client)  # the first request signs in; the counts below are the route's alone
    few, few_search = count_selects(client), count_selects(client, q="a")
    with db.write() as conn:
        for n in range(60):
            journal.post(
                conn,
                entry_date="2026-08-01",
                event="bill_added",
                source=journal.Source("bill", 900 + n, f"Extra Supplies X-{n}", 1),
                lines=[("expense_other", 100, 0), ("payable", 0, 100)],
                user_id=None,
            )
    assert read(client)["total"] == 201
    assert count_selects(client) == few
    assert count_selects(client, q="a") == few_search


def test_a_bad_limit_date_or_account_is_refused(client):
    def fields(**params) -> dict:
        r = client.get(JOURNAL, params=params)
        assert r.status_code == 422, r.text
        return r.json()["error"]["fields"]

    assert fields(limit=0) == {"limit": "This value isn't valid"}
    assert fields(limit=101) == {"limit": "This value isn't valid"}
    assert fields(offset=-1) == {"offset": "This value isn't valid"}
    assert fields(**{"from": "x"}) == {"from": "Choose a date"}
    assert fields(to="2026-02-30") == {"to": "Choose a date"}
    assert fields(**{"from": "2026-05-02", "to": "2026-05-01"}) == {
        "to": "Choose a date on or after the start date"
    }
    assert fields(kind="quote", id=1) == {"kind": "This value isn't valid"}
    assert fields(kind="invoice") == {"id": "This value isn't valid"}
    assert fields(id=1) == {"kind": "This value isn't valid"}
    assert read(client, limit=100)["total"] == 141
    r = client.get(JOURNAL, params={"account": "petty_cash"})
    assert r.status_code == 404, r.text
    assert r.json()["error"]["message"] == "This account doesn't exist."


def test_signed_out_the_journal_refuses(anon_client):
    r = anon_client.get(JOURNAL)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


def test_a_cursor_pages_the_other_filters_as_well(client):
    every = everything(client)
    # An account, a date range, and a document: each page equals the same slice of the whole list.
    cash = [e for e in every if any(line["account"] == "cash" for line in e["lines"])]
    page = read(client, account="cash", limit=4, **cursor(cash[3]))
    assert page["total"] == len(cash)
    assert [e["id"] for e in page["entries"]] == [e["id"] for e in cash[4:8]]

    dated = [e for e in every if "2026-03-01" <= e["entry_date"] <= "2026-08-31"]
    page = read(client, limit=4, **{"from": "2026-03-01", "to": "2026-08-31"}, **cursor(dated[3]))
    assert page["total"] == len(dated)
    assert [e["id"] for e in page["entries"]] == [e["id"] for e in dated[4:8]]

    paid = next(e for e in every if e["event"] == "invoice_paid")["source"]["id"]
    document = [e for e in every if e["source"]["kind"] == "invoice" and e["source"]["id"] == paid]
    assert len(document) >= 2
    page = read(client, kind="invoice", id=paid, limit=1, **cursor(document[0]))
    assert [e["id"] for e in page["entries"]] == [document[1]["id"]]
    assert page["total"] == len(document)


def test_a_number_too_large_for_the_database_is_refused_not_a_500(client):
    huge = 99_999_999_999_999_999_999
    for params in (
        {"entry": huge},
        {"id": huge, "kind": "invoice"},
        {"before_date": "2026-05-01", "before_id": huge},
    ):
        r = client.get(JOURNAL, params=params)
        assert r.status_code == 422, (params, r.status_code, r.text[:200])
