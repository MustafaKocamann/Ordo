// The light or dark mode: the default, keeping the choice, putting it on <html>, and sharing the
// tab's fallback with the language.
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readChoice, saveChoice } from "./i18n";
import { applyTheme, readTheme, setTheme, useTheme } from "./theme";

const blockStorage = () => {
  const blocked = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  window.name = "";
  applyTheme("light");
});

describe("theme", () => {
  it("is light until a mode is chosen", () => {
    expect(readTheme()).toBe("light");
  });

  it("ignores a stored value that isn't a mode", () => {
    localStorage.setItem("ordo.theme", "purple");
    expect(readTheme()).toBe("light");
  });

  it("keeps the choice in this browser", () => {
    setTheme("dark");
    expect(localStorage.getItem("ordo.theme")).toBe("dark");
    expect(readTheme()).toBe("dark");
    setTheme("light");
    expect(readTheme()).toBe("light");
  });

  it("puts the mode and the matching color-scheme on <html>", () => {
    setTheme("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    setTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("keeps the mode in the tab when storage is blocked", () => {
    blockStorage();
    setTheme("dark");
    expect(readTheme()).toBe("dark");
    setTheme("light");
    expect(readTheme()).toBe("light");
  });

  it("shares the tab with the language, so neither overwrites the other", () => {
    blockStorage();
    saveChoice("tr");
    setTheme("dark");
    expect(readChoice()).toBe("tr");
    expect(readTheme()).toBe("dark");
    saveChoice("en");
    expect(readTheme()).toBe("dark");
    expect(readChoice()).toBe("en");
    setTheme("light");
    expect(readChoice()).toBe("en");
  });

  it("leaves whatever else the tab holds alone", () => {
    blockStorage();
    window.name = "someone-else";
    setTheme("dark");
    expect(window.name.split(";")).toContain("someone-else");
  });

  it("tells the screens on it when the mode changes, without a reload", () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current).toBe("light");
    act(() => setTheme("dark"));
    expect(result.current).toBe("dark");
  });
});
