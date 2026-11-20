// The interface language. The English text is the key, so English needs no catalog except
// for count forms, and the server's English messages translate the same way.
// The language is chosen once per page load; changing it reloads the page.
import i18n from "i18next";
import en from "./locales/en.json";
import tr from "./locales/tr.json";

export const LANGS = ["en", "tr"] as const;
export type Lang = (typeof LANGS)[number];

const STORAGE_KEY = "ordo.lang";

/** The stored choice if it's one we have, else the browser's first language if Turkish, else English. */
export function pickLanguage(stored: string | null, browser: readonly string[]): Lang {
  if (stored === "en" || stored === "tr") return stored;
  return browser[0]?.toLowerCase().startsWith("tr") ? "tr" : "en";
}

// The tab's window.name holds a choice when storage is blocked (a private window, site data
// off). It survives the reload and the tab's navigation, and goes when the tab is closed. The
// language and the mode share it as "ordo.lang=tr;ordo.theme=dark", so neither overwrites the other.
const TAB_KEY = /(?:^|;)ordo\.lang=(en|tr)(?:;|$)/;

/** Keeps `key=value` in the tab, leaving every other entry there as it was. */
export function keepInTab(key: string, value: string) {
  const others = window.name.split(";").filter((part) => part && !part.startsWith(`${key}=`));
  window.name = [...others, `${key}=${value}`].join(";");
}

/** The language this browser chose, if any. */
export function readChoice(): string | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return stored;
  } catch {
    // storage blocked: try the tab
  }
  return TAB_KEY.exec(typeof window === "undefined" ? "" : window.name)?.[1] ?? null;
}

/** Keeps the choice in storage, or in the tab when storage is blocked. */
export function saveChoice(next: Lang) {
  try {
    localStorage.setItem(STORAGE_KEY, next);
    return;
  } catch {
    // storage blocked
  }
  keepInTab("ordo.lang", next);
}

i18n.init({
  resources: { en: { translation: en }, tr: { translation: tr } },
  lng: "en",
  fallbackLng: "en",
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  returnEmptyString: false,
  initAsync: false,
});

export let lang: Lang = "en";

/** Sets the language for t(), the format functions and the page's lang attribute. */
export function applyLanguage(next: Lang) {
  lang = next;
  i18n.changeLanguage(next);
  if (typeof document !== "undefined") document.documentElement.lang = next;
}

/** Saves the choice and reloads, so no screen keeps text in the old language. */
export function setLanguage(next: Lang) {
  saveChoice(next);
  applyLanguage(next);
  location.reload();
}

export const t = i18n.t.bind(i18n);

applyLanguage(
  pickLanguage(readChoice(), typeof navigator === "undefined" ? [] : navigator.languages),
);
