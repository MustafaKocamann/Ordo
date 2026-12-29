// architecture.md lists what some of ui/'s files hold, in brackets after the file's name.
// Twice a change added to one of them and left the list behind: ChartArea (chart follow-ups'
// M5) and moneyTicks and axisTicks (dashboard ticks' M1, 29 Dec 2026). So each file listed
// that way must have every one of its exports named there, as `code`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ARCHITECTURE = join(__dirname, "../../../docs/specs/architecture.md");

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
