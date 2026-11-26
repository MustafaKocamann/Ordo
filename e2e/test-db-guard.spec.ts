import { expect, test } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clearOldTestDbs } from "./global-setup";

// The setup clears test databases earlier runs left behind. Whatever folder the test database
// is put in, it must delete those and nothing else.
test("clearing old test databases keeps every other file in the folder", () => {
  const folder = mkdtempSync(join(tmpdir(), "ordo-guard-"));
  try {
    const keep = ["notes.txt", "ordo-test-notes.txt", "ordo.db"];
    const old = ["ordo-test-e2e-1.db", "ordo-test-e2e-1.db-wal", "ordo-test-e2e-1.db-shm"];
    const current = join(folder, "ordo-test-e2e-2.db");
    for (const name of [...keep, ...old]) writeFileSync(join(folder, name), "x");
    writeFileSync(current, "x");
    mkdirSync(join(folder, "ordo-test-dir.db"));

    clearOldTestDbs(current);

    for (const name of keep) expect(existsSync(join(folder, name)), name).toBe(true);
    expect(existsSync(join(folder, "ordo-test-dir.db")), "a folder").toBe(true);
    expect(existsSync(current), "this run's database").toBe(true);
    for (const name of old) expect(existsSync(join(folder, name)), name).toBe(false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("a test database outside the temp folder is refused before anything is deleted", () => {
  expect(() => clearOldTestDbs(join(process.cwd(), "ordo-test-e2e.db"))).toThrow(/must be in/);
});
