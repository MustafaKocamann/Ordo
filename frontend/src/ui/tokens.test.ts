// The brand colours have one source, styles.css, with a light and a dark value for each token. Code
// that needs a colour as a value (chart and SVG fills) takes it from tokens.ts, which must match in
// both modes; no other file writes a colour of its own.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { COLORS } from "./tokens";

const SRC = join(__dirname, "..");
const css = readFileSync(join(SRC, "styles.css"), "utf8");
const hexTokens = (block: string) =>
  Object.fromEntries(
    [...block.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [
      m[1],
      m[2].toLowerCase(),
    ]),
  );
const blockAfter = (opening: string) => {
  const start = css.indexOf(opening);
  return start < 0 ? "" : css.slice(start, css.indexOf("\n}", start));
};
const light = hexTokens(blockAfter("@theme {"));
// Dark mode changes some tokens and keeps the rest.
const dark = { ...light, ...hexTokens(blockAfter(':root[data-theme="dark"] {')) };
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
  it.each([
    ["light", light],
    ["dark", dark],
  ] as const)("tokens.ts matches every colour token in styles.css, in %s mode", (mode, css) => {
    const ts = Object.fromEntries(
      Object.entries(COLORS[mode]).map(([k, v]) => [kebab(k), v.toLowerCase()]),
    );
    expect(ts).toEqual(css);
  });

  it("styles.css gives dark mode its own page, panels and text", () => {
    for (const token of ["page", "panel", "raised", "ink", "ink-muted", "grid"])
      expect([token, dark[token]]).not.toEqual([token, light[token]]);
  });

  it("styles.css writes colours only in its two token blocks", () => {
    // A hex value in a rule would stay the same in dark mode; rules use var(--color-...).
    const inBlock = (i: number, opening: string) => {
      const start = css.slice(0, css.indexOf(opening)).split("\n").length;
      return i + 1 >= start && i + 1 <= start + blockAfter(opening).split("\n").length;
    };
    const found = css
      .split("\n")
      .flatMap((line, i) =>
        /#[0-9a-fA-F]{3,6}\b/.test(line) &&
        !inBlock(i, "@theme {") &&
        !inBlock(i, ':root[data-theme="dark"] {')
          ? [`styles.css:${i + 1}: ${line.trim()}`]
          : [],
      );
    expect(found).toEqual([]);
  });

  it("no component writes a colour of its own", () => {
    // A hex value, rgb(), Tailwind's own white and black, or ink with an opacity: none of these
    // follows the mode, so each would stay the same colour in dark mode.
    const OWN_COLOUR = [
      /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/,
      /rgba?\(/,
      /\b(?:bg|text|border|ring|fill|stroke|outline|shadow|from|via|to|divide|decoration|accent|caret)-(?:white|black)\b/,
      /\b[a-z]+-ink\/\d/,
    ];
    const found = sourceFiles(SRC)
      .filter((f) => !f.endsWith(join("ui", "tokens.ts")))
      .flatMap((f) =>
        readFileSync(f, "utf8")
          .split("\n")
          .flatMap((line, i) =>
            OWN_COLOUR.some((re) => re.test(line)) && !/^\s*(\/\/|\*)/.test(line)
              ? [`${relative(SRC, f)}:${i + 1}`]
              : [],
          ),
      );
    expect(found).toEqual([]);
  });
});
