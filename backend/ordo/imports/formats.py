"""The fixed rules: the fields of each kind of record, the headers and values Ordo knows (Salesforce
Data Loader's and Ordo's own, in English and Turkish), and the guess for a file's mapping.

A mapping is the whole plan for reading a text, the same object whether it comes from these rules,
the model or the person. It can name only the fields listed here.
"""

import re
from typing import Literal, NamedTuple

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ordo.crm.contacts import STATUSES
from ordo.crm.deals import STAGE_KEYS
from ordo.imports.parse import Amounts, Dates, Table

Kind = Literal["organizations", "contacts", "deals", "products"]
KINDS: tuple[Kind, ...] = ("organizations", "contacts", "deals", "products")
ValueField = Literal["stage", "status"]

FIELDS: dict[Kind, tuple[str, ...]] = {
    "organizations": ("name", "website", "industry", "notes"),
    "contacts": (
        "name",
        "first_name",
        "last_name",
        "email",
        "phone",
        "mobile_phone",
        "job_title",
        "organization",
        "status",
    ),
    "deals": ("name", "organization", "stage", "value", "probability", "close_date"),
    "products": ("name", "description", "unit_price"),
}

# Each set is a requirement: at least one of its fields is mapped.
REQUIRED: dict[Kind, list[set[str]]] = {
    "organizations": [{"name"}],
    "contacts": [{"name", "first_name", "last_name"}],
    "deals": [{"name"}, {"organization"}, {"stage"}, {"value"}, {"close_date"}],
    "products": [{"name"}, {"unit_price"}],
}

# The field whose values a mapping's `values` can turn into Ordo's, for each kind that has one.
VALUE_FIELD: dict[Kind, ValueField] = {"deals": "stage", "contacts": "status"}
VALUE_TARGETS: dict[ValueField, tuple[str, ...]] = {
    "stage": tuple(STAGE_KEYS),
    "status": STATUSES,
}

MAX_VALUES = 100
MAX_VALUE_LENGTH = 200

ADD_ACCOUNT_NAME = (
    "This export has AccountId but not Account.Name. "
    "Add Account.Name to the export's query, so Ordo can find each organization by its name."
)
EXPORT_PRICEBOOK = (
    "This looks like a Product2 export, which has no prices. "
    "Export PricebookEntry with Product2.Name, Product2.Description and UnitPrice instead."
)


def header_key(text: str) -> str:
    """A header or a value as Ordo compares it: capitals, extra spaces and Turkish dots ignored."""
    folded = text.lower().replace("\u0307", "").replace("ı", "i")
    return " ".join(folded.split())


# Ordo's own labels, in Turkish as the screens show them. A test checks them against tr.json.
LABELS_TR = {
    "Name": "Ad",
    "Website": "Web sitesi",
    "Industry": "Sektör",
    "Notes": "Notlar",
    "Email": "E-posta",
    "Phone": "Telefon",
    "Job title": "Unvan",
    "Organization": "Kuruluş",
    "Status": "Durum",
    "Stage": "Aşama",
    "Value": "Tutar",
    "Probability": "Olasılık",
    "Close date": "Kapanış tarihi",
    "Description": "Açıklama",
    "Unit price": "Birim fiyat",
    "New": "Yeni",
    "Qualified": "Nitelikli",
    "Proposal": "Teklif",
    "Negotiation": "Pazarlık",
    "Won": "Kazanıldı",
    "Lost": "Kaybedildi",
    "Lead": "Aday",
    "Customer": "Müşteri",
}

_ORDO_LABELS: dict[Kind, dict[str, str]] = {
    "organizations": {
        "Name": "name",
        "Website": "website",
        "Industry": "industry",
        "Notes": "notes",
    },
    "contacts": {
        "Name": "name",
        "Email": "email",
        "Phone": "phone",
        "Job title": "job_title",
        "Organization": "organization",
        "Status": "status",
    },
    "deals": {
        "Name": "name",
        "Organization": "organization",
        "Stage": "stage",
        "Value": "value",
        "Probability": "probability",
        "Close date": "close_date",
    },
    "products": {"Name": "name", "Description": "description", "Unit price": "unit_price"},
}

_DATA_LOADER: dict[Kind, dict[str, str]] = {
    "organizations": {
        "Name": "name",
        "Website": "website",
        "Industry": "industry",
        "Description": "notes",
    },
    "contacts": {
        "FirstName": "first_name",
        "LastName": "last_name",
        "Name": "name",
        "Email": "email",
        "Phone": "phone",
        "MobilePhone": "mobile_phone",
        "Title": "job_title",
        "Account.Name": "organization",
    },
    "deals": {
        "Name": "name",
        "StageName": "stage",
        "Amount": "value",
        "Probability": "probability",
        "CloseDate": "close_date",
        "Account.Name": "organization",
    },
    "products": {
        "Product2.Name": "name",
        "Name": "name",
        "Product2.Description": "description",
        "UnitPrice": "unit_price",
    },
}


def _headers(kind: Kind) -> dict[str, str]:
    known: dict[str, str] = {}
    for source in (_DATA_LOADER[kind], _ORDO_LABELS[kind]):
        for header, field in source.items():
            known.setdefault(header_key(header), field)
    for english, field in _ORDO_LABELS[kind].items():
        known.setdefault(header_key(LABELS_TR[english]), field)
    return known


HEADERS: dict[Kind, dict[str, str]] = {kind: _headers(kind) for kind in KINDS}

_SALESFORCE_STAGES = {
    "Prospecting": "new",
    "Qualification": "qualified",
    "Needs Analysis": "qualified",
    "Value Proposition": "proposal",
    "Id. Decision Makers": "proposal",
    "Perception Analysis": "proposal",
    "Proposal/Price Quote": "proposal",
    "Negotiation/Review": "negotiation",
    "Closed Won": "won",
    "Closed Lost": "lost",
}
_STATUS_NAMES = {"Lead": "lead", "Qualified": "qualified", "Customer": "customer"}


def _values(field: ValueField) -> dict[str, str]:
    names = (
        {s.title(): s for s in STAGE_KEYS} | _SALESFORCE_STAGES
        if field == "stage"
        else _STATUS_NAMES
    )
    known = {header_key(text): key for text, key in names.items()}
    for english, key in names.items():
        if english in LABELS_TR:
            known[header_key(LABELS_TR[english])] = key
    return known


KNOWN_VALUES: dict[ValueField, dict[str, str]] = {f: _values(f) for f in ("stage", "status")}


def known_value(field: ValueField, text: str) -> str | None:
    return KNOWN_VALUES[field].get(header_key(text))


# The mapping


class Mapping(BaseModel):
    """How to read a text. The browser sends it back as the person left it, and the model's answer
    is checked against it: anything it doesn't allow is refused."""

    model_config = ConfigDict(extra="forbid")

    kind: Kind
    columns: list[str | None] = Field(max_length=500)
    amounts: Amounts = "dot"
    dates: Dates = "iso"
    values: dict[ValueField, dict[str, str]] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _allowed(self):
        fields = [f for f in self.columns if f is not None]
        for field in fields:
            if field not in FIELDS[self.kind]:
                raise ValueError(f"{field} isn't a field of {self.kind}")
        if len(set(fields)) != len(fields):
            raise ValueError("A field can go to one column only")
        for field, values in self.values.items():
            if VALUE_FIELD.get(self.kind) != field:
                raise ValueError(f"{self.kind} have no {field}")
            if len(values) > MAX_VALUES:
                raise ValueError("Too many values")
            for source, target in values.items():
                if len(source) > MAX_VALUE_LENGTH or target not in VALUE_TARGETS[field]:
                    raise ValueError(f"{target} isn't a {field}")
        return self

    def column_of(self, field: str) -> int | None:
        return self.columns.index(field) if field in self.columns else None


def settles(kind: Kind, columns: list[str | None]) -> bool:
    return all(need & set(filter(None, columns)) for need in REQUIRED[kind])


# The guess


class Guess(NamedTuple):
    mapping: Mapping | None
    settled: bool
    hints: list[str]


def _columns(kind: Kind, headers: list[str]) -> list[str | None]:
    """Each header's field by the fixed rules; a later header for a field already used gets none."""
    used: set[str] = set()
    columns: list[str | None] = []
    for header in headers:
        field = HEADERS[kind].get(header_key(header))
        columns.append(None if field in used else field)
        if field:
            used.add(field)
    return columns


def _kind(headers: list[str]) -> Kind | None:
    """The kind whose required fields are all found and that finds the most columns. A tie, such
    as a file with only a Name column, is left to the person."""
    found = {kind: _columns(kind, headers) for kind in KINDS}
    counts = {k: sum(f is not None for f in c) for k, c in found.items() if settles(k, c)}
    if not counts:
        return None
    best = max(counts.values())
    winners = [k for k, n in counts.items() if n == best]
    return winners[0] if len(winners) == 1 else None


def _values_in(table: Table, column: int | None) -> list[str]:
    if column is None:
        return []
    return [v[column].strip() for _, v in table.rows if column < len(v) and v[column].strip()]


def _amounts(values: list[str]) -> Amounts:
    comma = re.compile(r".*,\d{1,2}|\d{1,3}(\.\d{3})+")
    return "comma" if any(comma.fullmatch(re.sub(r"[\s$]", "", v)) for v in values) else "dot"


def _dates(values: list[str]) -> Dates:
    if all(re.match(r"\d{4}-\d{2}-\d{2}", v) for v in values):
        return "iso"
    if any("." in v for v in values):
        return "dmy"
    parts = [re.split(r"[/-]", v) for v in values]
    if any(len(p) == 3 and p[0].isdigit() and int(p[0]) > 12 for p in parts):
        return "dmy"
    return "mdy"


def _hints(kind: Kind | None, headers: list[str]) -> list[str]:
    keys = {header_key(h) for h in headers}
    hints = []
    if kind in (None, "contacts", "deals") and "accountid" in keys and "account.name" not in keys:
        hints.append(ADD_ACCOUNT_NAME)
    if "unitprice" not in keys and keys & {"productcode", "family", "product2id"}:
        hints.append(EXPORT_PRICEBOOK)
    return hints


def guess(table: Table, kind: Kind | None) -> Guess:
    """The fixed rules' mapping for a table, for the kind the person chose or the one found."""
    kind = kind or _kind(table.headers)
    if kind is None:
        return Guess(None, False, _hints(None, table.headers))
    columns = _columns(kind, table.headers)
    money = next((columns.index(f) for f in ("value", "unit_price") if f in columns), None)
    close = columns.index("close_date") if "close_date" in columns else None
    mapping = Mapping(
        kind=kind,
        columns=columns,
        amounts=_amounts(_values_in(table, money)),
        dates=_dates(_values_in(table, close)),
    )
    return Guess(mapping, settles(kind, columns), _hints(kind, table.headers))
