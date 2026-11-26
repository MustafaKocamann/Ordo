// Guards that keep the end-to-end tests away from the real data.
// The guard runs when the config loads, before any server starts; the fingerprint of every
// file in data/ is taken here and checked again after the last test.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = join(ROOT, "data");
export const REAL_DB = join(DATA_DIR, "ordo.db");
/** The session auth.setup.ts saves, which every spec starts with. Git ignores e2e/.auth/. */
export const AUTH_FILE = join(ROOT, "e2e", ".auth", "ayse.json");
/** For test.use({ storageState }): a browser that has never signed in. */
export const SIGNED_OUT = { cookies: [], origins: [] };

const norm = (p: string) => resolve(p).toLowerCase();

export function guardTestDb(path: string) {
  const temp = norm(tmpdir());
  if (norm(path) === norm(REAL_DB)) throw new Error(`E2E tests must never use the real database: ${path}`);
  if (!norm(path).startsWith(temp + sep)) throw new Error(`E2E test database must be in ${tmpdir()}, not ${path}`);
  if (!/^ordo-test-.*\.db$/i.test(basename(path))) throw new Error(`E2E test database must be named ordo-test-*.db: ${path}`);
}

function filesIn(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? filesIn(path) : [path];
  });
}

function fingerprint(): string {
  const parts = filesIn(DATA_DIR).map((p) => {
    const s = statSync(p);
    return `${p}:${s.size}:${s.mtimeMs}:${createHash("sha256").update(readFileSync(p)).digest("hex")}`;
  });
  return parts.sort().join("|");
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

const TEST_DB_FILE = /^ordo-test-.*\.db(-wal|-shm|-journal)?$/i;

/** Deletes the test databases earlier runs couldn't, next to this run's. Nothing else is touched. */
export function clearOldTestDbs(dbPath: string) {
  guardTestDb(dbPath);
  const folder = dirname(dbPath);
  mkdirSync(folder, { recursive: true });
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (!entry.isFile() || !TEST_DB_FILE.test(entry.name) || path.startsWith(dbPath)) continue;
    try {
      unlinkSync(path);
    } catch {
      // still open by a run that hasn't ended; a later run deletes it
    }
  }
}

export default function globalSetup() {
  const dbPath = process.env.ORDO_DB_PATH!;
  clearOldTestDbs(dbPath);
  const before = fingerprint();

  return () => {
    removeTestDb(dbPath);
    if (fingerprint() !== before) {
      throw new Error("A file in data/ changed during the test run. The tests must never touch it.");
    }
  };
}
