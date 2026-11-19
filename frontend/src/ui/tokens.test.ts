// The brand colours have one source, styles.css. Code that needs a colour as a value (chart and SVG
// fills) takes it from tokens.ts, which must match; no other file writes a colour of its own.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { COLOR } from "./tokens";

const SRC = join(__dirname, "..");
const css = readFileSync(join(SRC, "styles.css"), "utf8");
const cssTokens = Object.fromEntries(
  [...css.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2].toLowerCase()]),
);
const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourceFiles(join(dir, e.name))
      : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)
        ? [join(dir, e.name)]
        : [],
  );

describe("brand colours", () => {
  it("tokens.ts matches the tokens in styles.css", () => {
    for (const [key, value] of Object.entries(COLOR))
      expect([key, cssTokens[kebab(key)]]).toEqual([key, value.toLowerCase()]);
  });

  it("no component writes a colour of its own", () => {
    const found = sourceFiles(SRC)
      .filter((f) => !f.endsWith(join("ui", "tokens.ts")))
      .flatMap((f) =>
        readFileSync(f, "utf8")
          .split("\n")
          .flatMap((line, i) =>
            /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/.test(line) && !/^\s*(\/\/|\*)/.test(line)
              ? [`${relative(SRC, f)}:${i + 1}`]
              : [],
          ),
      );
    expect(found).toEqual([]);
  });
});
