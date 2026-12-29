"""Run the books' seven checks on every company in the app's database, changing nothing.

`npm run books:check` reads the shared database (DATABASE_URL in .env), as after a deploy;
`npm run books:check:local` reads the local SQLite file. The checks are test_books_checks.py's,
which is frozen, so this file only runs them, all in one `db.read()`: on Postgres a read-only
transaction that sees one moment, so a save during the run can't make two checks disagree.
"""

import argparse
import os
import sys
import traceback
from collections.abc import Callable

from sqlalchemy import select
from test_books_checks import check_the_books

from ordo import db, settings
from ordo.companies import companies


def failed_check(error: AssertionError) -> str:
    """The check that failed and its message, such as `payable_equals_the_unpaid_bills`."""
    frames = [
        frame
        for frame in traceback.extract_tb(error.__traceback__)
        if frame.filename.endswith("test_books_checks.py")
    ]
    name = next(
        (frame.name for frame in reversed(frames) if frame.name != "check_the_books"), "a check"
    )
    return f"{name}: {error}" if str(error) else name


def main(argv: list[str] | None = None, out: Callable[[str], object] = print) -> int:
    parser = argparse.ArgumentParser(prog="npm run books:check", description=__doc__)
    parser.add_argument("--local", action="store_true", help="read the local SQLite file instead")
    if parser.parse_args(argv).local:
        os.environ["ORDO_LOCAL"] = "1"
        path = settings.db_path()
        if not path.exists():
            out(f"No local database at {path}: start npm run dev:local once.")
            return 1
    with db.read() as conn:
        rows = conn.execute(select(companies.c.id, companies.c.name).order_by(companies.c.id)).all()
        failed = 0
        for company_id, name in rows:
            try:
                check_the_books(conn, company_id)
            except AssertionError as error:
                failed += 1
                out(f"FAIL  {company_id} {name}: {failed_check(error)}")
            else:
                out(f"ok    {company_id} {name}")
    out(f"{len(rows) - failed} of {len(rows)} companies' books pass the seven checks.")
    return 1 if failed or not rows else 0


if __name__ == "__main__":
    sys.exit(main())
