// backend/tests/test_books_checks.py holds the books' four checks, and no change may edit it
// (docs/specs/testing.md): a check that a change could loosen would prove nothing. Its hash is
// written here once. Windows checks the file out with CRLF and CI with LF, so "\r" is taken
// out before hashing.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const FROZEN = "backend/tests/test_books_checks.py";
const HASH = "e1e46a3e7eb7ca5c4e7c29d4b2145d89d6be6a8bc6b103f8708a5070a9804300";

const text = readFileSync(FROZEN, "utf8").replaceAll("\r", "");
const hash = createHash("sha256").update(text).digest("hex");

if (hash !== HASH) {
  console.error(
    "test_books_checks.py is frozen: no change may edit it (docs/specs/testing.md).",
  );
  process.exit(1);
}
