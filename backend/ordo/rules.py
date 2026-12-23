"""Field rules more than one area checks: a website, an email address and a phone number.

Each takes the trimmed value (None when blank) and returns what to store, or raises ValueError
with the message the forms show too (docs/specs/records.md, Data rules).
"""

import re

from email_validator import EmailNotValidError, validate_email

WEBSITE = re.compile(
    r"^https?://([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9](:\d+)?([/?#]\S*)?$",
    re.IGNORECASE,
)
PHONE = re.compile(r"^[0-9 +\-()]+$")


def website(v: str | None) -> str | None:
    """A valid http(s) address, with https:// added when it's left out."""
    if v is None:
        return None
    if not re.match(r"^[a-z][a-z0-9+.-]*://", v, re.IGNORECASE):
        v = "https://" + v
    if not WEBSITE.match(v):
        raise ValueError("Enter a valid web address, like example.com")
    return v


def email(v: str | None) -> str | None:
    if v is None:
        return None
    try:
        validate_email(v, check_deliverability=False)
    except EmailNotValidError:
        raise ValueError("Enter a valid email address") from None
    return v


def phone(v: str | None) -> str | None:
    """Digits, spaces and + - ( ) only, with at least one digit."""
    if v is not None and not (PHONE.match(v) and any(ch.isdigit() for ch in v)):
        raise ValueError("Use only digits, spaces and + - ( )")
    return v
