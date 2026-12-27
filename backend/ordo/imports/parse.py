"""Reading an import's text into a header and rows, and reading one value as Ordo stores it.

A value that can't be read is passed on as the text it was, so the area's own model refuses it
with the form's message: these functions never make up a message of their own.
"""

import csv
import io
import re
from decimal import Decimal
from typing import Literal, NamedTuple

from ordo.errors import ApiError

MAX_BYTES = 1024 * 1024
MAX_ROWS = 1000
MAX_COLUMNS = 500

# One value may be as long as the whole text: Python's csv stops at 128 KB by default.
csv.field_size_limit(MAX_BYTES)

TOO_LARGE = "This is over 1 MB. Split it into smaller files."
TOO_MANY_ROWS = "This has more than 1,000 rows. Split it into smaller files."
NO_ROWS = "There are no rows under the column names."
TOO_MANY_COLUMNS = "This has more than 500 columns. Leave out the ones you don't need."

# The separators Ordo tries, in the order a tie is settled: a comma is the likeliest inside a value.
SEPARATORS = ("\t", ";", ",")

Amounts = Literal["dot", "comma"]
Dates = Literal["iso", "dmy", "mdy"]


class Table(NamedTuple):
    headers: list[str]
    # (the line the row starts on, its values), in the file's order, blank rows left out
    rows: list[tuple[int, list[str]]]


def separator(header_line: str) -> str:
    """The separator that splits the header line into the most columns, outside quotes."""
    counts = {s: len(next(csv.reader([header_line], delimiter=s))) for s in SEPARATORS}
    return max(SEPARATORS, key=lambda s: counts[s])


def read_table(text: str) -> Table:
    if len(text.encode()) > MAX_BYTES:
        raise ApiError(413, "import_too_large", TOO_LARGE)
    text = text.removeprefix("\ufeff")
    first = next((line for line in text.splitlines() if line.strip()), "")
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=separator(first))
    headers: list[str] | None = None
    rows: list[tuple[int, list[str]]] = []
    start = 1
    for values in reader:
        line, start = start, reader.line_num + 1
        if not any(v.strip() for v in values):
            continue
        if headers is None:
            headers = [v.strip() for v in values]
            if len(headers) > MAX_COLUMNS:
                raise ApiError(422, "import_too_many_columns", TOO_MANY_COLUMNS)
            continue
        rows.append((line, values))
        if len(rows) > MAX_ROWS:
            raise ApiError(422, "import_too_many_rows", TOO_MANY_ROWS)
    if not rows or headers is None:
        raise ApiError(422, "import_no_rows", NO_ROWS)
    return Table(headers, rows)


# One value

_AMOUNT = {
    "dot": re.compile(r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?"),
    "comma": re.compile(r"(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?"),
}


def amount(text: str, style: Amounts) -> int | str | None:
    """Whole cents, read with Decimal and never a float; None when blank."""
    s = re.sub(r"\s", "", text).removeprefix("$").removesuffix("$")
    if not s:
        return None
    if not _AMOUNT[style].fullmatch(s):
        return text
    if style == "dot":
        s = s.replace(",", "")
    else:
        s = s.replace(".", "").replace(",", ".")
    return int(Decimal(s) * 100)


_ISO = re.compile(r"(\d{4}-\d{2}-\d{2})(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?")
_PARTS = re.compile(r"(\d{1,2})[./-](\d{1,2})[./-](\d{4})")


def date(text: str, style: Dates) -> str | None:
    """An ISO date, whatever the style, when the text is ISO; else read by the style."""
    s = text.strip()
    if not s:
        return None
    if m := _ISO.fullmatch(s):
        return m.group(1)
    m = _PARTS.fullmatch(s)
    if m is None or style == "iso":
        return text
    first, second, year = m.groups()
    day, month = (first, second) if style == "dmy" else (second, first)
    return f"{year}-{int(month):02}-{int(day):02}"


def whole(text: str) -> int | str | None:
    """A whole number, with an optional % and a decimal part of zeros."""
    s = re.sub(r"\s", "", text).removesuffix("%")
    if not s:
        return None
    m = re.fullmatch(r"(\d+)(?:[.,]0+)?", s)
    return int(m.group(1)) if m else text
