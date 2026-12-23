// Every screen in frontend/src/routes.tsx is in each end-to-end walk: the Tab walk, the console
// walk, the Turkish walk and the setup step's warm-up. Twice a new screen was in none of them
// (billing's I7, companies' I3), so a console error, English text or a missing focus ring there
// passed every check. A walk names a screen by a path, with a real id where the route has one.
import { readFileSync } from "node:fs";

const WALKS = [
  "e2e/keyboard.spec.ts",
  "e2e/console.spec.ts",
  "e2e/turkish.spec.ts",
  "e2e/auth.setup.ts",
];

const routes = readFileSync("frontend/src/routes.tsx", "utf8");
// A route that only sends the browser on to another one has no screen of its own.
const redirects = new Set(
  [...routes.matchAll(/path: "([^"]+)",\s*element: <Navigate/g)].map(
    (m) => m[1],
  ),
);
const screens = [
  "/",
  ...[...routes.matchAll(/path: "([^"]+)"/g)]
    .map((m) => m[1])
    .filter((path) => path !== "*" && !redirects.has(path))
    .map((path) => `/${path}`),
];

const problems = [];
for (const walk of WALKS) {
  const visited = [
    ...readFileSync(walk, "utf8").matchAll(/["'`](\/[^"'`\s]*)["'`]/g),
  ].map((m) => m[1].split("?")[0]);
  const missing = screens.filter((screen) => {
    const pattern = new RegExp(`^${screen.replace(/:[a-z]+/g, "[^/]+")}$`);
    return !visited.some((path) => pattern.test(path));
  });
  if (missing.length > 0)
    problems.push(`${walk} doesn't visit: ${missing.join(", ")}`);
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(
    "Add each screen to that walk's list (docs/specs/testing.md, End to end).",
  );
  process.exit(1);
}
