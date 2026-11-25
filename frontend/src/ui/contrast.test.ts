// Contrast in both modes (spec: Colour tokens, Keyboard and focus). Text reaches 4.5:1 on every
// surface it's shown on, and the focus ring 3:1. Values come from tokens.ts, which tokens.test.ts
// keeps equal to styles.css.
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
