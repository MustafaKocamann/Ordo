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
    assert page["total"] == 147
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
    assert read(client, events="invoice_paid")["total"] == 147


def test_a_page_is_limit_entries_and_total_counts_them_all(client):
    every = everything(client)
    page = read(client, limit=5, offset=5)
    assert page["total"] == 147
    assert [e["id"] for e in page["entries"]] == [e["id"] for e in every[5:10]]
    past = read(client, offset=200)
    assert past == {"total": 147, "entries": []}
    # A search pages the matches, not the entries: the second match is on the second page.
    riverbank = [e["id"] for e in every if "Riverbank" in e["source"]["label"]]
    assert len(riverbank) == 13
    second = read(client, q="riverbank", limit=1, offset=1)
    assert second["total"] == 13
    assert [e["id"] for e in second["entries"]] == riverbank[1:2]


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
    assert read(client)["total"] == 207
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
    assert read(client, limit=100)["total"] == 147
    r = client.get(JOURNAL, params={"account": "petty_cash"})
    assert r.status_code == 404, r.text
    assert r.json()["error"]["message"] == "This account doesn't exist."


def test_signed_out_the_journal_refuses(anon_client):
    r = anon_client.get(JOURNAL)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"
