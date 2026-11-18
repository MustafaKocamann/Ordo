// Guards that keep the end-to-end tests away from the real database.
// The guard runs when the config loads, before any server starts; the fingerprint of
// data/ordo.db is taken here and checked again after the last test.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const REAL_DB = join(ROOT, "data", "ordo.db");

const norm = (p: string) => resolve(p).toLowerCase();

export function guardTestDb(path: string) {
  const temp = norm(tmpdir());
  if (norm(path) === norm(REAL_DB)) throw new Error(`E2E tests must never use the real database: ${path}`);
  if (!norm(path).startsWith(temp + sep)) throw new Error(`E2E test database must be in ${tmpdir()}, not ${path}`);
  if (!/^ordo-test-.*\.db$/i.test(basename(path))) throw new Error(`E2E test database must be named ordo-test-*.db: ${path}`);
}

function fingerprint(): string {
  const parts = [REAL_DB, `${REAL_DB}-wal`].map((p) => {
    if (!existsSync(p)) return `${p}:none`;
    const s = statSync(p);
    return `${p}:${s.size}:${s.mtimeMs}:${createHash("sha256").update(readFileSync(p)).digest("hex")}`;
  });
  return parts.join("|");
}

function removeTestDb(path: string) {
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      unlinkSync(path + suffix);
    } catch {
      // still open or already gone; the temp folder is cleaned on the next run
    }
  }
}

export default function globalSetup() {
  const dbPath = process.env.ORDO_DB_PATH!;
  guardTestDb(dbPath);
  // Test databases live in their own temp folder; clear what earlier runs couldn't delete.
  const folder = dirname(dbPath);
  mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(folder)) {
    if (!join(folder, name).startsWith(dbPath)) rmSync(join(folder, name), { recursive: true, force: true });
  }
  const before = fingerprint();

  return () => {
    removeTestDb(dbPath);
    if (fingerprint() !== before) {
      throw new Error("data/ordo.db changed during the test run. The tests must never touch it.");
    }
  };
}
