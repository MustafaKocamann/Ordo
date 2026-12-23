// backend/tests/test_books_checks.py holds the books' seven checks, and no change may edit it
// (docs/specs/testing.md): a check that a change could loosen would prove nothing. Its hash is
// written here once. Windows checks the file out with CRLF and CI with LF, so "\r" is taken
// out before hashing.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const FROZEN = "backend/tests/test_books_checks.py";
const HASH = "daf8739f4f28bf20f5928e4254d4e03f7b654ac1fbadf3c71f9615e11f675e0e";

const text = readFileSync(FROZEN, "utf8").replaceAll("\r", "");
const hash = createHash("sha256").update(text).digest("hex");

if (hash !== HASH) {
  console.error(
    "test_books_checks.py is frozen: no change may edit it (docs/specs/testing.md).",
  );
  process.exit(1);
}
