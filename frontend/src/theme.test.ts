// The theme: the default, keeping the choice, putting the mode on <html>, following the device for
// System, and sharing the tab's fallback with the language.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readChoice, saveChoice } from "./i18n";
import { readThemeChoice, setThemeChoice, useTheme, useThemeChoice } from "./theme";

const blockStorage = () => {
  const blocked = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
};

/** Stands in for the device's light or dark setting; the returned function changes it. */
function stubDevice(dark: boolean) {
  const listeners = new Set<() => void>();
  let matches = dark;
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    get matches() {
      return matches;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  return (next: boolean) => {
    matches = next;
    for (const listener of listeners) listener();
  };
}

const mode = () => document.documentElement.dataset.theme;

afterEach(() => {
  setThemeChoice("light");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.name = "";
});

describe("theme", () => {
  it("is light until a theme is chosen", () => {
    expect(readThemeChoice()).toBe("light");
  });

  it("gives light for a stored value it doesn't know", () => {
    localStorage.setItem("ordo.theme", "purple");
    expect(readThemeChoice()).toBe("light");
  });

  it("keeps the choice in this browser, System included", () => {
    setThemeChoice("dark");
    expect(localStorage.getItem("ordo.theme")).toBe("dark");
    expect(readThemeChoice()).toBe("dark");
    setThemeChoice("system");
    expect(readThemeChoice()).toBe("system");
  });

  it("puts the mode and the matching color-scheme on <html>", () => {
    setThemeChoice("dark");
    expect(mode()).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    setThemeChoice("light");
    expect(mode()).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("with System, takes the device's mode and changes with it", () => {
    const setDevice = stubDevice(true);
    setThemeChoice("system");
    expect(mode()).toBe("dark");
    setDevice(false);
    expect(mode()).toBe("light");
    setDevice(true);
    expect(mode()).toBe("dark");
  });

  it("stops following the device once another theme is chosen", () => {
    const setDevice = stubDevice(true);
    setThemeChoice("system");
    setThemeChoice("light");
    setDevice(true);
    expect(mode()).toBe("light");
  });

  it("is light with System on a browser that can't tell the device's setting", () => {
    setThemeChoice("system");
    expect(mode()).toBe("light");
  });

  it("keeps the choice in the tab when storage is blocked, System included", () => {
    blockStorage();
    setThemeChoice("dark");
    expect(readThemeChoice()).toBe("dark");
    setThemeChoice("system");
    expect(readThemeChoice()).toBe("system");
  });

  it("shares the tab with the language, so neither overwrites the other", () => {
    blockStorage();
    saveChoice("tr");
    setThemeChoice("dark");
    expect(readChoice()).toBe("tr");
    expect(readThemeChoice()).toBe("dark");
    saveChoice("en");
    expect(readThemeChoice()).toBe("dark");
    expect(readChoice()).toBe("en");
    setThemeChoice("light");
    expect(readChoice()).toBe("en");
  });

  it("leaves whatever else the tab holds alone", () => {
    blockStorage();
    window.name = "someone-else";
    setThemeChoice("dark");
    expect(window.name.split(";")).toContain("someone-else");
  });

  it("tells the screens on it when the mode or the choice changes, without a reload", () => {
    const setDevice = stubDevice(false);
    const { result } = renderHook(() => [useTheme(), useThemeChoice()]);
    expect(result.current).toEqual(["light", "light"]);
    act(() => setThemeChoice("dark"));
    expect(result.current).toEqual(["dark", "dark"]);
    act(() => setThemeChoice("system"));
    expect(result.current).toEqual(["light", "system"]);
    act(() => setDevice(true));
    expect(result.current).toEqual(["dark", "system"]);
  });
});

// index.html sets the mode before the first paint, with its own copy of the reading above: a
// script there can't import theme.ts. If the two drift apart, a dark tab with storage blocked
// flashes light on every reload (REVIEW.md, dark mode's D3).
describe("index.html's first-paint script", () => {
  const html = readFileSync(join(__dirname, "..", "index.html"), "utf8");
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";

  /** The mode the script puts on <html>, then the one theme.ts gives for the same browser. */
  const both = () => {
    delete document.documentElement.dataset.theme;
    new Function(script)();
    const first = mode();
    setThemeChoice(readThemeChoice());
    return [first, mode()];
  };

  it("is there to run", () => {
    expect(script).toContain("ordo.theme");
  });

  it.each([
    ["a stored dark", () => localStorage.setItem("ordo.theme", "dark"), "dark"],
    [
      "a stored System on a dark device",
      () => {
        localStorage.setItem("ordo.theme", "system");
        stubDevice(true);
      },
      "dark",
    ],
    [
      "a stored System that can't tell the device's",
      () => localStorage.setItem("ordo.theme", "system"),
      "light",
    ],
    [
      "storage blocked, with dark kept in the tab",
      () => {
        window.name = "someone-else;ordo.theme=dark";
        blockStorage();
      },
      "dark",
    ],
    ["nothing chosen", () => {}, "light"],
  ])("picks the mode theme.ts does for %s", (_, given, expected) => {
    given();
    expect(both()).toEqual([expected, expected]);
  });
});
