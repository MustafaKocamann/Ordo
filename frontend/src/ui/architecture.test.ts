// architecture.md lists what some of ui/'s files hold, in brackets after the file's name.
// Twice a change added to one of them and left the list behind: ChartArea (chart follow-ups'
// M5) and moneyTicks and axisTicks (dashboard ticks' M1, 29 Dec 2026). So each file listed
// that way must have every one of its exports named there, as `code`.
// Then the Balance sheet left out balance_sheet.py and its three frontend files, as Profit and
// loss had left out its own (30 Dec 2026): so every backend module, and every file in a frontend
// folder whose line lists its files by name, must be named too.
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../../..");
const ARCHITECTURE = join(ROOT, "docs/specs/architecture.md");

/** The frontend folders whose line in the layout lists each of its own files by name. */
const LISTED_IN_FULL = ["accounting"];

/** A frontend folder's line in the layout, with the lines that carry it on. */
export function folderLine(markdown: string, folder: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex(
    (text, i) =>
      i > lines.findIndex((l) => l.startsWith("frontend/")) && text.startsWith(`    ${folder}/ `),
  );
  if (start < 0) return "";
  let end = start + 1;
  while (end < lines.length && /^ {22}\S/.test(lines[end])) end += 1;
  return lines.slice(start, end).join("\n");
}

/** Each backend module, as a path under backend/ordo, without migrations' versions. */
function backendModules(): string[] {
  return readdirSync(join(ROOT, "backend/ordo"), { recursive: true, encoding: "utf8" })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => path.endsWith(".py") && !path.endsWith("__init__.py"))
    .filter((path) => !path.includes("__pycache__/") && !path.startsWith("migrations/versions/"));
}

/** A frontend folder's own files, without its tests and its subfolders. */
function frontendFiles(folder: string): string[] {
  return readdirSync(join(ROOT, "frontend/src", folder), { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => entry.name)
    .filter((name) => !name.includes(".test."));
}

describe("architecture.md's layout", () => {
  it("finds a frontend folder's line and the lines that carry it on", () => {
    const layout = [
      "backend/",
      "    books/        x.py",
      "frontend/",
      "    books/        a.tsx and",
      "                      b.ts",
      "    other/        c.ts",
    ].join("\n");
    expect(folderLine(layout, "books")).toBe(
      "    books/        a.tsx and\n                      b.ts",
    );
    expect(folderLine(layout, "none")).toBe("");
  });

  it("names every backend module", () => {
    const markdown = readFileSync(ARCHITECTURE, "utf8");
    const modules = backendModules();
    expect(modules.length).toBeGreaterThan(20);
    const missing = modules.filter((path) => !markdown.includes(basename(path)));
    expect(missing, `architecture.md doesn't name ${missing.join(", ")}`).toEqual([]);
  });

  it("names every file of a frontend folder whose line lists its files", () => {
    const markdown = readFileSync(ARCHITECTURE, "utf8");
    for (const folder of LISTED_IN_FULL) {
      const line = folderLine(markdown, folder);
      expect(line, `architecture.md has no frontend line for ${folder}/`).not.toBe("");
      const missing = frontendFiles(folder).filter((name) => !line.includes(name));
      expect(
        missing,
        `architecture.md's ${folder}/ line doesn't name ${missing.join(", ")}`,
      ).toEqual([]);
    }
  });
});

/** Each `name.ts(x) (...)` on the ui/ line, with what its brackets say. */
export function listedFiles(markdown: string): Map<string, string> {
  const line = markdown.split("\n").find((text) => /^\s+ui\/\s/.test(text)) ?? "";
  const files = new Map<string, string>();
  for (const match of line.matchAll(/(\w+\.tsx?) \(/g)) {
    let depth = 1;
    let end = match.index + match[0].length;
    for (; end < line.length && depth > 0; end += 1) {
      if (line[end] === "(") depth += 1;
      if (line[end] === ")") depth -= 1;
    }
    files.set(match[1], line.slice(match.index + match[0].length, end - 1));
  }
  return files;
}

export function exportsOf(source: string): string[] {
  return [
    ...source.matchAll(/^export (?:async )?(?:function|const|class|type|interface) (\w+)/gm),
  ].map((match) => match[1]);
}

describe("architecture.md's ui/ line", () => {
  it("reads the files listed with brackets and their exports", () => {
    const files = listedFiles("    ui/  pieces: a.tsx (`One`, a box (round)), and b.ts (`two`)\n");
    expect([...files]).toEqual([
      ["a.tsx", "`One`, a box (round)"],
      ["b.ts", "`two`"],
    ]);
    expect(
      exportsOf("export function One() {}\nexport const two = 2;\nconst three = 3;\n"),
    ).toEqual(["One", "two"]);
  });

  it("names every export of each file it lists with brackets", () => {
    const files = listedFiles(readFileSync(ARCHITECTURE, "utf8"));
    expect(files.size).toBeGreaterThan(0);
    for (const [file, said] of files) {
      const missing = exportsOf(readFileSync(join(__dirname, file), "utf8")).filter(
        (name) => !said.includes(`\`${name}\``),
      );
      expect(
        missing,
        `architecture.md's ui/ line doesn't name ${file}'s ${missing.join(", ")}`,
      ).toEqual([]);
    }
  });
});
