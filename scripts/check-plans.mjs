// Every change's plan.md ends in a Review Focus list (docs/REVIEW.md, "Before asking for a
// review"). Two changes reached review without one, so lint checks it.
// docs/changes/mvp/ is the first build, written before the rule.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const CHANGES = "docs/changes";
const BEFORE_THE_RULE = new Set(["mvp"]);

const missing = readdirSync(CHANGES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !BEFORE_THE_RULE.has(entry.name))
  .map((entry) => join(CHANGES, entry.name, "plan.md"))
  .filter(
    (plan) =>
      existsSync(plan) &&
      !/^#+\s*Review Focus\b/im.test(readFileSync(plan, "utf8")),
  );

if (missing.length > 0) {
  console.error(`No "Review Focus" heading in: ${missing.join(", ")}`);
  console.error(
    "Add one listing what the reviewer should look at hardest (docs/REVIEW.md).",
  );
  process.exit(1);
}
