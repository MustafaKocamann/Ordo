// Contrast in both modes (spec: Colour tokens, Keyboard and focus). Text reaches 4.5:1 on every
// surface it's shown on, and the focus ring 3:1. Values come from tokens.ts, which tokens.test.ts
// keeps equal to styles.css.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STAGE_STYLE } from "./badges";
import { COLORS, type ColorName, type Mode } from "./tokens";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const luminance = (c: number[]) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** `top` at `share` opacity over `base`, as the eye sees it. */
const over = (top: number[], share: number, base: number[]) =>
  top.map((v, i) => Math.round(v * share + base[i] * (1 - share)));

/** Every surface text sits on, by name. */
function surfaces(mode: Mode): Record<string, number[]> {
  const c = (k: ColorName) => rgb(COLORS[mode][k]);
  return {
    page: c("page"),
    panel: c("panel"),
    raised: c("raised"),
    column: c("column"),
    "mist-tint": c("mistTint"),
    "veil 60% on page": over(c("veil"), 0.6, c("page")),
    "veil 70% on page": over(c("veil"), 0.7, c("page")),
    "veil 70% on column": over(c("veil"), 0.7, c("column")),
  };
}

const TEXT: ColorName[] = [
  "ink",
  "inkMuted",
  "seaGreenText",
  "marigoldText",
  "coralText",
  "ceruleanStrong",
  "raspberryStrong",
];

/** Chips: each tint with the text that goes on it. */
const CHIPS: [ColorName, ColorName][] = [
  ["seaTint", "seaGreenText"],
  ["marigoldTint", "marigoldText"],
  ["coralTint", "coralText"],
  ["ceruleanTint", "ceruleanStrong"],
  ["raspberryTint", "raspberryStrong"],
  ["mistTint", "ink"],
  ["mistTint", "inkMuted"],
  // The highlighted item in row menus, the pipeline's menus and the combobox list.
  ["ceruleanTint", "ink"],
];

/** Secondary buttons (Cancel) carry ink, at rest and on hover. */
const BUTTONS: [ColorName, ColorName][] = [
  ["secondary", "ink"],
  ["secondaryHover", "ink"],
];

/** Text on a fill that is the same in both modes. */
const FILLS: [ColorName, ColorName, string][] = [
  ["seaGreen", "midnight", "primary button, Won, the account menu's initials"],
  ["marigold", "midnight", "Proposal"],
  ["coral", "midnight", "Negotiation"],
  ["seaMist", "midnight", "New"],
  ["ceruleanDeep", "white", "Qualified in the funnel"],
  ["raspberryDeep", "white", "delete button"],
];

/**
 * Midnight on Raspberry (Lost in the funnel) is ≈3.3:1, an existing light-mode bug. Light mode
 * stays as it was in the dark-mode change, so it is listed here until its own change fixes it.
 */
const KNOWN_EXCEPTIONS = ["lost: midnight on raspberry"];

const MODES: Mode[] = ["light", "dark"];

/**
 * Each class rule in styles.css with the text colour and the background it ends up with: what it
 * sets itself, else what the rule its state comes from sets (`.btn-secondary[aria-disabled]:hover`
 * from `.btn-secondary[aria-disabled]`, then `.btn-secondary`). A new pair written there is
 * checked without being listed by hand: three times one wasn't (Copilot's cards' M5, dark mode's
 * D6, Aged balances' I2, where Today on today was ink-muted on secondary, ≈3.4:1 in dark mode).
 * It reads styles.css only, not the Tailwind classes in components.
 */
function stylesPairs(): {
  rule: string;
  text: ColorName;
  background?: ColorName | "transparent";
}[] {
  const css = readFileSync(join(__dirname, "..", "styles.css"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const token = (name: string) =>
    name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()) as ColorName;
  const rules = new Map<string, { text?: ColorName; background?: ColorName | "transparent" }>();
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const background = body.match(
      /background(?:-color)?:\s*(?:var\(--color-([a-z-]+)\)|transparent)/,
    );
    const text = body.match(/(?:^|[;\s])color:\s*var\(--color-([a-z-]+)\)/);
    for (const one of selectors.split(",")) {
      const rule = one.trim().replace(/\s+/g, " ");
      if (!rule.startsWith(".")) continue; // the token blocks and :root's dark-mode overrides
      const r = rules.get(rule) ?? {};
      if (background) r.background = background[1] ? token(background[1]) : "transparent";
      if (text) r.text = token(text[1]);
      rules.set(rule, r);
    }
  }
  // A rule's last attribute, pseudo-class, class or descendant taken off: the rule it builds on.
  const shorter = (rule: string) =>
    rule.replace(/(\[[^\]]*\]|::?[\w-]+(\([^)]*\))?|\.[\w-]+| [^ ]+)$/, "").trim();
  const inherited = <K extends "text" | "background">(rule: string, key: K) => {
    for (let r = rule; r; r = shorter(r)) if (rules.get(r)?.[key]) return rules.get(r)![key];
    return undefined;
  };
  return [...rules.keys()].flatMap((rule) => {
    const text = inherited(rule, "text");
    return text ? [{ rule, text, background: inherited(rule, "background") }] : [];
  });
}

describe.each(MODES)("%s mode", (mode) => {
  const c = (k: ColorName) => rgb(COLORS[mode][k]);

  it("text reaches 4.5:1 on every surface", () => {
    const low = TEXT.flatMap((text) =>
      Object.entries(surfaces(mode)).flatMap(([name, surface]) => {
        const r = ratio(c(text), surface);
        return r < 4.5 ? [`${text} on ${name}: ${r.toFixed(2)}`] : [];
      }),
    );
    expect(low).toEqual([]);
  });

  it("each text colour styles.css gives a class reaches 4.5:1 on the background it ends up with", () => {
    const pairs = stylesPairs();
    expect(pairs.length).toBeGreaterThan(10);
    const low = pairs.flatMap(({ rule, text, background }) => {
      // On no background of its own (or a transparent one) it sits on a surface, so it has to be a
      // text colour the surfaces test checks.
      if (!background || background === "transparent")
        return TEXT.includes(text) ? [] : [`${rule}: ${text} on any surface isn't checked`];
      const r = ratio(c(text), c(background));
      return r < 4.5 ? [`${rule}: ${text} on ${background}: ${r.toFixed(2)}`] : [];
    });
    expect(low).toEqual([]);
  });

  it("chip text reaches 4.5:1 on its tint", () => {
    const low = CHIPS.filter(([tint, text]) => ratio(c(text), c(tint)) < 4.5);
    expect(low).toEqual([]);
  });

  it("secondary button text reaches 4.5:1", () => {
    const low = BUTTONS.filter(([surface, text]) => ratio(c(text), c(surface)) < 4.5);
    expect(low).toEqual([]);
  });

  it("text on fills reaches 4.5:1", () => {
    const low = FILLS.filter(([fill, text]) => ratio(c(text), c(fill)) < 4.5);
    expect(low).toEqual([]);
  });

  it("the selected option and chart tooltips read clearly", () => {
    expect(ratio(c("panel"), c("ink"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(c("tooltipInk"), c("tooltip"))).toBeGreaterThanOrEqual(4.5);
  });

  it("an input's border stands out more on hover than at rest", () => {
    expect(ratio(c("fieldHover"), c("panel"))).toBeGreaterThan(ratio(c("seaMist"), c("panel")));
  });

  it("the focus ring reaches 3:1 against the page, panels, raised surfaces and columns", () => {
    for (const surface of ["page", "panel", "raised", "column"] as ColorName[])
      expect([surface, ratio(c("ceruleanStrong"), c(surface)) >= 3]).toEqual([surface, true]);
  });
});

it("a secondary button stands out from a dialog in dark mode at least as much as in light", () => {
  const apart = (m: Mode) => ratio(rgb(COLORS[m].secondary), rgb(COLORS[m].raised));
  expect(apart("dark")).toBeGreaterThanOrEqual(apart("light"));
});

describe("fills that carry text", () => {
  it("are the same colour in both modes", () => {
    for (const [fill, text] of FILLS) {
      expect([fill, COLORS.dark[fill]]).toEqual([fill, COLORS.light[fill]]);
      expect([text, COLORS.dark[text]]).toEqual([text, COLORS.light[text]]);
    }
  });

  it("are what every stage's funnel band uses, and its text reaches 4.5:1 apart from the known exception", () => {
    // The name of a token that has this value in both modes; none means the colour would change.
    const fixed = (hex: string) =>
      (Object.keys(COLORS.light) as ColorName[]).find(
        (k) => COLORS.light[k] === hex && COLORS.dark[k] === hex,
      );
    const low = Object.entries(STAGE_STYLE).flatMap(([stage, s]) => {
      const [fill, text] = [fixed(s.fill), fixed(s.text)];
      return !fill || !text || ratio(rgb(s.fill), rgb(s.text)) < 4.5
        ? [`${stage}: ${text ?? s.text} on ${fill ?? s.fill}`]
        : [];
    });
    expect(low).toEqual(KNOWN_EXCEPTIONS);
  });
});
