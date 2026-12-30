// The colour tokens as values, for code that can't use a class: chart and SVG fills.
// styles.css is the source; tokens.test.ts checks that both modes here match it.
import { useTheme } from "../theme";

const LIGHT = {
  page: "#f0f4f5",
  panel: "#ffffff",
  ink: "#073b4c",
  inkMuted: "#52707a",
  grid: "#e3eaec",
  seaGreen: "#06d6a0",
  seaGreenText: "#037a5b",
  seaTint: "#e1f8f1",
  marigold: "#ffc145",
  marigoldText: "#8a5a00",
  marigoldTint: "#fff3d6",
  coral: "#f78c6b",
  coralText: "#b4471f",
  coralTint: "#fde9e2",
  cerulean: "#118ab2",
  ceruleanStrong: "#0c6a8a",
  ceruleanTint: "#e2f1f7",
  raspberry: "#ef476f",
  raspberryStrong: "#c42350",
  raspberryTint: "#fde6ec",
  seaMist: "#cdd8db",
  mistTint: "#eef2f3",
  column: "#e8eef0",
  raised: "#ffffff",
  veil: "#ffffff",
  tooltip: "#073b4c",
  tooltipInk: "#ffffff",
  secondary: "#eef2f3",
  secondaryHover: "#e2e9eb",
  fieldHover: "#a9babf",
  midnight: "#073b4c",
  white: "#ffffff",
  ceruleanDeep: "#0c6a8a",
  raspberryDeep: "#c42350",
  seaGreenHover: "#05c492",
  raspberryDeepHover: "#a91d44",
};

export type ColorName = keyof typeof LIGHT;

const DARK: Record<ColorName, string> = {
  ...LIGHT,
  page: "#04232e",
  panel: "#000000",
  raised: "#123845",
  ink: "#cdd8db",
  inkMuted: "#8ca6ae",
  grid: "#1c3d48",
  seaGreenText: "#3ee2b6",
  seaTint: "#07382d",
  marigoldText: "#ffcf6e",
  marigoldTint: "#3b2c0b",
  coralText: "#ffa184",
  coralTint: "#3e1f16",
  ceruleanStrong: "#5bc0e3",
  ceruleanTint: "#0a3242",
  raspberryStrong: "#ff7d9b",
  raspberryTint: "#3f1220",
  mistTint: "#123642",
  column: "#0b303c",
  veil: "#12404e",
  tooltip: "#cdd8db",
  tooltipInk: "#073b4c",
  secondary: "#21505f",
  secondaryHover: "#2a5d6d",
  fieldHover: "#eef2f3",
};

export const COLORS = { light: LIGHT, dark: DARK };
export type Mode = keyof typeof COLORS;
export type Colors = Record<ColorName, string>;

/**
 * The current mode's colours. Recharts sets fills as SVG attributes, where CSS variables don't
 * work, so a chart takes its colours from here and redraws when the mode changes.
 */
export function useColors(): Colors {
  return COLORS[useTheme()];
}

/** A PDF is printed on white whatever the theme, so it takes the light mode's colours. */
export const PRINT = {
  ink: LIGHT.ink,
  muted: LIGHT.inkMuted,
  rule: LIGHT.grid,
  shade: LIGHT.page,
  seaGreen: LIGHT.seaGreen,
  marigold: LIGHT.marigold,
  coral: LIGHT.coral,
};

/** Fills and the text on them, the same in both modes, so the stage colours read the same. */
export const FIXED = {
  seaGreen: LIGHT.seaGreen,
  marigold: LIGHT.marigold,
  coral: LIGHT.coral,
  cerulean: LIGHT.cerulean,
  raspberry: LIGHT.raspberry,
  seaMist: LIGHT.seaMist,
  midnight: LIGHT.midnight,
  white: LIGHT.white,
  ceruleanDeep: LIGHT.ceruleanDeep,
  raspberryDeep: LIGHT.raspberryDeep,
};
