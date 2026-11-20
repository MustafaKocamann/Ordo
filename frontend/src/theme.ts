// Light or dark mode. Light is the default; the device's own setting is not followed. Unlike the
// language, a change applies at once, without a reload. index.html sets the saved mode before the
// first paint with the same keys, so a refresh never flashes light.
import { useSyncExternalStore } from "react";
import { keepInTab } from "./i18n";
import type { Mode } from "./ui/tokens";

const STORAGE_KEY = "ordo.theme";
const TAB_KEY = /(?:^|;)ordo\.theme=(light|dark)(?:;|$)/;

const isMode = (value: string | null | undefined): value is Mode =>
  value === "light" || value === "dark";

/** The mode this browser chose: from storage, else from the tab, else light. */
export function readTheme(): Mode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isMode(stored)) return stored;
  } catch {
    // storage blocked: try the tab
  }
  const inTab = TAB_KEY.exec(window.name)?.[1];
  return isMode(inTab) ? inTab : "light";
}

function saveTheme(next: Mode) {
  try {
    localStorage.setItem(STORAGE_KEY, next);
    return;
  } catch {
    // storage blocked
  }
  keepInTab("ordo.theme", next);
}

/** Puts the mode on <html>, with the matching color-scheme for the browser's own parts. */
export function applyTheme(next: Mode) {
  current = next;
  document.documentElement.dataset.theme = next;
  document.documentElement.style.colorScheme = next;
  for (const listener of listeners) listener();
}

/** Saves the choice and changes the mode on screen at once. */
export function setTheme(next: Mode) {
  saveTheme(next);
  applyTheme(next);
}

let current: Mode = readTheme();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The current mode; a screen using it redraws when the mode changes. */
export function useTheme(): Mode {
  return useSyncExternalStore(subscribe, () => current);
}

applyTheme(current);
