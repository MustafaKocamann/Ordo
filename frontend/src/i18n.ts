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

function storedLanguage(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // storage blocked: fall back to the browser's language
  }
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
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // storage blocked: the choice lasts until the page is closed
  }
  applyLanguage(next);
  location.reload();
}

export const t = i18n.t.bind(i18n);

applyLanguage(pickLanguage(storedLanguage(), typeof navigator === "undefined" ? [] : navigator.languages));
