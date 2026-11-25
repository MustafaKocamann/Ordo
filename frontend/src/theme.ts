// Light, dark, or the device's own setting. Light is the default. Unlike the language, a change
// applies at once, without a reload, and System follows the device while Ordo is open. index.html
// sets the mode before the first paint with the same keys, so a refresh never flashes light.
import { useSyncExternalStore } from "react";
import { keepInTab } from "./i18n";
import type { Mode } from "./ui/tokens";

export type ThemeChoice = "light" | "dark" | "system";

const STORAGE_KEY = "ordo.theme";
const TAB_KEY = /(?:^|;)ordo\.theme=(light|dark|system)(?:;|$)/;
const DEVICE_DARK = "(prefers-color-scheme: dark)";

const isChoice = (value: string | null | undefined): value is ThemeChoice =>
  value === "light" || value === "dark" || value === "system";

/** The theme this browser chose: from storage, else from the tab, else light. */
export function readThemeChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isChoice(stored)) return stored;
  } catch {
    // storage blocked: try the tab
  }
  const inTab = TAB_KEY.exec(window.name)?.[1];
  return isChoice(inTab) ? inTab : "light";
}

function saveChoice(next: ThemeChoice) {
  try {
    localStorage.setItem(STORAGE_KEY, next);
    return;
  } catch {
    // storage blocked
  }
  keepInTab("ordo.theme", next);
}

const deviceIsDark = () => window.matchMedia?.(DEVICE_DARK).matches ?? false;
const modeFor = (choice: ThemeChoice): Mode =>
  choice === "system" ? (deviceIsDark() ? "dark" : "light") : choice;

let choice: ThemeChoice = readThemeChoice();
let mode: Mode = modeFor(choice);
let stopFollowing: (() => void) | null = null;
const listeners = new Set<() => void>();

/** Puts the mode on <html>, with the matching color-scheme for the browser's own parts. */
function show(next: Mode) {
  mode = next;
  document.documentElement.dataset.theme = next;
  document.documentElement.style.colorScheme = next;
  for (const listener of listeners) listener();
}

/** With System, the mode changes whenever the device's setting does. */
function followDevice(on: boolean) {
  stopFollowing?.();
  stopFollowing = null;
  if (!on || !window.matchMedia) return;
  const query = window.matchMedia(DEVICE_DARK);
  const onChange = () => show(query.matches ? "dark" : "light");
  query.addEventListener("change", onChange);
  stopFollowing = () => query.removeEventListener("change", onChange);
}

function applyChoice(next: ThemeChoice) {
  choice = next;
  followDevice(next === "system");
  show(modeFor(next));
}

/** Saves the choice and changes the mode on screen at once. */
export function setThemeChoice(next: ThemeChoice) {
  saveChoice(next);
  applyChoice(next);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The mode in use, light or dark; a screen using it redraws when it changes. */
export function useTheme(): Mode {
  return useSyncExternalStore(subscribe, () => mode);
}

/** The choice in the menu: light, dark or system. */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => choice);
}

applyChoice(choice);
