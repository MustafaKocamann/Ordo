"""Reading an import's text, with no database: the limits, the separator, the rows, amounts,
dates, the headers Ordo knows, the kind of record, and the guesses for amounts and dates."""

import json
from pathlib import Path

import pytest

from ordo import settings
from ordo.errors import ApiError
from ordo.imports import formats, parse

FIXTURES = Path(__file__).parent / "fixtures" / "import"
TR = json.loads((settings.ROOT / "frontend" / "src" / "locales" / "tr.json").read_text("utf-8"))


def sample(name: str) -> str:
    return (FIXTURES / name).read_bytes().decode("utf-8")


def refused(text: str) -> ApiError:
    with pytest.raises(ApiError) as error:
        parse.read_table(text)
    return error.value


# The limits


def test_text_over_1_mb_is_refused_before_it_is_read():
    error = refused("Name\n" + "x" * parse.MAX_BYTES)
    assert (error.status, error.code, error.message) == (413, "import_too_large", parse.TOO_LARGE)


def test_1_mb_counts_bytes_not_characters():
    # "ş" is two bytes in UTF-8: half a megabyte of them is a whole one.
    assert refused("Ad\n" + "ş" * (parse.MAX_BYTES // 2)).code == "import_too_large"


def test_1000_rows_are_read_and_1001_are_refused():
    rows = "".join(f"Org {n}\n" for n in range(1000))
    assert len(parse.read_table("Name\n" + rows).rows) == 1000
    error = refused("Name\n" + rows + "One more\n")
    assert (error.status, error.code, error.message) == (
        422,
        "import_too_many_rows",
        parse.TOO_MANY_ROWS,
    )


@pytest.mark.parametrize("text", ["", "   \n\n", "Name,Website\n", "Name\n\n  \n"])
def test_a_header_with_no_rows_is_refused(text):
    error = refused(text)
    assert (error.status, error.code, error.message) == (422, "import_no_rows", parse.NO_ROWS)


def test_the_messages_have_turkish():
    for message in (parse.TOO_LARGE, parse.TOO_MANY_ROWS, parse.NO_ROWS):
        assert message in TR


# Columns and rows


def test_a_data_loader_file_is_read_with_its_quotes_and_line_breaks():
    table = parse.read_table(sample("account.csv"))
    assert table.headers == ["ID", "NAME", "WEBSITE", "INDUSTRY", "DESCRIPTION", "OWNERID"]
    assert [line for line, _ in table.rows] == [2, 3, 4]
    assert table.rows[0][1][4] == "Fleet of 40 trucks, two depots"
    assert table.rows[2][1][4] == "Buys yearly.\r\nPays on time."


def test_a_line_number_counts_the_line_breaks_inside_quotes():
    table = parse.read_table('Name,Notes\nA,"one\ntwo"\nB,x\n')
    assert [line for line, _ in table.rows] == [2, 4]


@pytest.mark.parametrize(
    ("text", "separator"),
    [
        ("Name,Website\nA,a.example\n", ","),
        ("Ad;Tutar\nA;1.234,56\n", ";"),
        ("Name\tNotes\nA\tone, two\n", "\t"),
        # A tie goes to the tab, then the semicolon: the comma is the likeliest inside a value.
        ("Name\tA;B,C\nx\ty\n", "\t"),
        ("Name;A,B\nx;y\n", ";"),
    ],
)
def test_the_separator_is_the_one_that_splits_the_header_most(text, separator):
    assert parse.separator(text.splitlines()[0]) == separator
    assert len(parse.read_table(text).headers) == 2


def test_a_turkish_file_with_a_byte_order_mark_and_semicolons():
    table = parse.read_table(sample("firsatlar-tr.csv"))
    assert table.headers == ["Ad", "Kuruluş", "Aşama", "Tutar", "Olasılık", "Kapanış tarihi"]
    assert table.rows[0][1][3] == "1.234,56"


def test_a_pasted_table_skips_blank_lines_and_trims_headers():
    table = parse.read_table(sample("pasted.txt"))
    assert table.headers == ["Firma", "Yetkili", "Tel", "E-posta adresi"]
    assert [line for line, _ in table.rows] == [2, 4]
    assert parse.read_table("  Name  ,Website\nA,b\n").headers == ["Name", "Website"]


# Values


@pytest.mark.parametrize(
    ("text", "style", "value"),
    [
        ("24000.00", "dot", 2_400_000),
        ("1200.5", "dot", 120_050),
        ("1,234.56", "dot", 123_456),
        ("$ 950", "dot", 95_000),
        ("950 $", "dot", 95_000),
        ("1.234,56", "comma", 123_456),
        ("12.000", "comma", 1_200_000),
        ("0,5", "comma", 50),
        ("1 234,56", "comma", 123_456),
        ("", "dot", None),
        ("  ", "comma", None),
        # Not an amount: the text goes on as it is, and the form's own rule gives the message.
        ("12.345", "dot", "12.345"),
        ("1,2,3", "dot", "1,2,3"),
        ("about 400", "dot", "about 400"),
        ("1.234,56", "dot", "1.234,56"),
        ("-40", "dot", "-40"),
        ("1e5", "dot", "1e5"),
    ],
)
def test_an_amount_is_read_as_whole_cents(text, style, value):
    assert parse.amount(text, style) == value


@pytest.mark.parametrize(
    ("text", "style", "value"),
    [
        ("2026-12-27", "iso", "2026-12-27"),
        ("2026-12-27T00:00:00.000Z", "iso", "2026-12-27"),
        ("2026-12-27", "dmy", "2026-12-27"),
        ("27.12.2026", "dmy", "2026-12-27"),
        ("5/1/2027", "dmy", "2027-01-05"),
        ("12/27/2026", "mdy", "2026-12-27"),
        ("1/5/2027", "mdy", "2027-01-05"),
        ("", "iso", None),
        ("27.12.2026", "iso", "27.12.2026"),
        ("next week", "dmy", "next week"),
    ],
)
def test_a_date_is_read_as_iso(text, style, value):
    assert parse.date(text, style) == value


@pytest.mark.parametrize(
    ("text", "value"),
    [("75", 75), ("75%", 75), (" 60 % ", 60), ("60.0", 60), ("60,0", 60), ("", None)]
    + [("high", "high"), ("60.5", "60.5")],
)
def test_a_probability_is_a_whole_number(text, value):
    assert parse.whole(text) == value


# The headers Ordo knows


def test_headers_are_matched_ignoring_capitals_spaces_and_turkish_dots():
    assert formats.header_key("  Account.Name ") == formats.header_key("ACCOUNT.NAME")
    assert formats.header_key("OLASILIK") == formats.header_key("Olasılık")
    assert formats.header_key("KAPANIŞ  TARİHİ") == formats.header_key("Kapanış tarihi")


def test_ordos_turkish_labels_are_the_screens_words():
    """The server has no catalogs, so the Turkish headers it knows are checked against them."""
    for english, turkish in formats.LABELS_TR.items():
        assert TR[english] == turkish, english


def test_every_known_header_names_a_field_of_its_kind():
    for kind, headers in formats.HEADERS.items():
        assert set(headers.values()) <= set(formats.FIELDS[kind]), kind


@pytest.mark.parametrize(
    ("name", "kind", "columns"),
    [
        (
            "account.csv",
            "organizations",
            [None, "name", "website", "industry", "notes", None],
        ),
        (
            "contact.csv",
            "contacts",
            [
                None,
                "first_name",
                "last_name",
                "email",
                "phone",
                "mobile_phone",
                "job_title",
                None,
                "organization",
            ],
        ),
        (
            "opportunity.csv",
            "deals",
            [None, "name", "stage", "value", "probability", "close_date", None, "organization"],
        ),
        (
            "pricebookentry.csv",
            "products",
            [None, "name", "description", "unit_price", None],
        ),
        (
            "firsatlar-tr.csv",
            "deals",
            ["name", "organization", "stage", "value", "probability", "close_date"],
        ),
    ],
)
def test_the_fixed_rules_settle_a_known_file(name, kind, columns):
    guess = formats.guess(parse.read_table(sample(name)), None)
    assert guess.settled
    assert guess.mapping is not None
    assert (guess.mapping.kind, guess.mapping.columns) == (kind, columns)


def test_unknown_headers_leave_the_kind_unknown():
    guess = formats.guess(parse.read_table(sample("pasted.txt")), None)
    assert (guess.settled, guess.mapping) == (False, None)


def test_a_chosen_kind_is_kept_and_settled_only_with_its_required_fields():
    table = parse.read_table(sample("account.csv"))
    guess = formats.guess(table, "contacts")
    assert guess.mapping is not None
    assert guess.mapping.kind == "contacts"
    assert guess.mapping.columns == [None, "name", None, None, None, None]
    assert guess.settled
    deals = formats.guess(table, "deals")
    assert deals.mapping is not None
    assert (deals.mapping.kind, deals.settled) == ("deals", False)


def test_a_name_alone_could_be_any_kind_so_it_is_not_settled():
    guess = formats.guess(parse.read_table("Name\nKestrel\n"), None)
    assert (guess.settled, guess.mapping) == (False, None)


def test_a_field_is_used_once_and_a_later_column_for_it_is_left_out():
    guess = formats.guess(parse.read_table("Name,Product2.Name,UnitPrice\nA,B,1\n"), None)
    assert guess.mapping is not None
    assert guess.mapping.columns == ["name", None, "unit_price"]


# The guesses


def test_amounts_and_dates_are_guessed_from_the_values():
    turkish = formats.guess(parse.read_table(sample("firsatlar-tr.csv")), None).mapping
    assert turkish is not None
    assert (turkish.amounts, turkish.dates) == ("comma", "dmy")
    loader = formats.guess(parse.read_table(sample("opportunity.csv")), None).mapping
    assert loader is not None
    assert (loader.amounts, loader.dates) == ("dot", "iso")


@pytest.mark.parametrize(
    ("dates", "style"),
    [
        (["12/27/2026", "1/5/2027"], "mdy"),
        (["27/12/2026", "1/5/2027"], "dmy"),
        (["1/5/2027"], "mdy"),
        (["2026-12-27", ""], "iso"),
    ],
)
def test_the_date_style_guess(dates, style):
    rows = "".join(f"Deal,Acme,New,1,,{d}\n" for d in dates)
    text = "Name,Organization,Stage,Value,Probability,Close date\n" + rows
    mapping = formats.guess(parse.read_table(text), None).mapping
    assert mapping is not None
    assert mapping.dates == style


# Hints


def test_an_export_with_only_account_id_gets_a_hint():
    text = '"ID","FIRSTNAME","LASTNAME","ACCOUNTID"\n"1","Mira","Okafor","0015g1"\n'
    guess = formats.guess(parse.read_table(text), None)
    assert guess.hints == [formats.ADD_ACCOUNT_NAME]


def test_a_product2_export_gets_a_hint_to_export_pricebookentry():
    guess = formats.guess(parse.read_table(sample("product2.csv")), None)
    assert formats.EXPORT_PRICEBOOK in guess.hints
    assert formats.guess(parse.read_table(sample("pricebookentry.csv")), None).hints == []


OPPORTUNITY_BY_ID = (
    "ID,NAME,ACCOUNTID,STAGENAME,AMOUNT,CLOSEDATE,DESCRIPTION\n"
    "1,Fleet,0015g1,Prospecting,10,2027-01-01,x\n"
)


@pytest.mark.parametrize(
    ("text", "kind", "hint"),
    [
        (OPPORTUNITY_BY_ID, "deals", formats.ADD_ACCOUNT_NAME),
        (sample("product2.csv"), "products", formats.EXPORT_PRICEBOOK),
    ],
)
def test_a_salesforce_export_is_its_own_kind_even_when_it_cant_be_settled(text, kind, hint):
    """Name and Description are an Account's too: an Opportunity or Product2 export missing a
    column Ordo needs is still that export, never organizations."""
    table = parse.read_table(text)
    guess = formats.guess(table, None)
    assert guess.mapping is not None
    assert (guess.mapping.kind, guess.settled, hint in guess.hints) == (kind, False, True)
    assert formats.known(table)


@pytest.mark.parametrize(
    "name", ["account.csv", "contact.csv", "opportunity.csv", "pricebookentry.csv", "product2.csv"]
)
def test_every_data_loader_file_is_known(name):
    assert formats.known(parse.read_table(sample(name)))


def test_unknown_columns_or_a_name_alone_arent_known():
    assert not formats.known(parse.read_table(sample("pasted.txt")))
    assert not formats.known(parse.read_table("Name,Firma\nKestrel,x\n"))


def test_the_hints_have_turkish():
    assert formats.ADD_ACCOUNT_NAME in TR
    assert formats.EXPORT_PRICEBOOK in TR


# Known values


@pytest.mark.parametrize(
    ("text", "stage"),
    [
        ("Prospecting", "new"),
        ("Needs Analysis", "qualified"),
        ("Id. Decision Makers", "proposal"),
        ("Proposal/Price Quote", "proposal"),
        ("NEGOTIATION/REVIEW", "negotiation"),
        ("Closed Won", "won"),
        ("closed lost", "lost"),
        ("Teklif", "proposal"),
        ("Kazanıldı", "won"),
        ("Negotiation", "negotiation"),
        ("Discovery", None),
    ],
)
def test_salesforces_and_ordos_stages_are_known(text, stage):
    assert formats.known_value("stage", text) == stage


@pytest.mark.parametrize(
    ("text", "status"),
    [("Lead", "lead"), ("customer", "customer"), ("Aday", "lead"), ("Müşteri", "customer")]
    + [("Nitelikli", "qualified"), ("Hot", None)],
)
def test_ordos_statuses_are_known(text, status):
    assert formats.known_value("status", text) == status
