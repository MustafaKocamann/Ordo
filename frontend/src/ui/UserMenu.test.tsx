import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import { fakeServer, renderApp, WARM_UP } from "../crm/testing";
import { applyLanguage } from "../i18n";
import { setThemeChoice } from "../theme";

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

// The first whole-app render in a file pays for loading every screen, outside the 1 s a test gets.
beforeAll(async () => {
  fakeServer();
  renderApp("/nowhere");
  await screen.findByRole("heading", { level: 1 }, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  user = userEvent.setup({ delay: null });
});
afterEach(() => {
  act(() => setThemeChoice("light"));
  applyLanguage("en");
  vi.unstubAllGlobals();
  localStorage.clear();
});

const button = () => screen.findByRole("button", { name: "Account menu" });
const mode = () => document.documentElement.dataset.theme;

describe("UserMenu", () => {
  it("shows the person's initials, and their name and email in the menu", async () => {
    fakeServer();
    renderApp("/nowhere");
    const trigger = await button();
    expect(trigger).toHaveTextContent("AD");
    await user.click(trigger);
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent("Ayşe Demir");
    expect(menu).toHaveTextContent("ayse@ordo.local");
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("applies Dark at once and keeps the menu open, and System follows the device", async () => {
    const setDevice = stubDevice(false);
    fakeServer();
    renderApp("/nowhere");
    await user.click(await button());
    await user.click(await screen.findByRole("menuitemradio", { name: "Dark" }));
    expect(mode()).toBe("dark");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await user.click(screen.getByRole("menuitemradio", { name: "System" }));
    expect(mode()).toBe("light");
    act(() => setDevice(true));
    expect(mode()).toBe("dark");
  });

  it("leaves the page's scrollbar alone while open, so nothing shifts sideways", async () => {
    fakeServer();
    renderApp("/nowhere");
    await user.click(await button());
    await screen.findByRole("menu");
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
    expect(document.body.style.overflow).not.toBe("hidden");
  });

  it("signs out to the sign-in screen", async () => {
    fakeServer();
    renderApp("/nowhere");
    await user.click(await button());
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Sign in to Ordo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Account menu" })).toBeNull();
  });

  it("opens with Enter, moves with the arrows, and Esc closes it and gives focus back", async () => {
    fakeServer();
    renderApp("/nowhere");
    const trigger = await button();
    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu");
    await user.keyboard("{ArrowDown}");
    const focused = document.activeElement;
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).not.toBe(focused);
    expect(document.activeElement).toHaveAttribute("role", "menuitemradio");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("reads Hesap menüsü, Tema, Açık, Koyu, Sistem and Çıkış yap in Turkish", async () => {
    applyLanguage("tr");
    fakeServer();
    renderApp("/nowhere");
    await user.click(await screen.findByRole("button", { name: "Hesap menüsü" }));
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent("Tema");
    expect(screen.getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual([
      "Açık",
      "Koyu",
      "Sistem",
    ]);
    expect(screen.getByRole("menuitem", { name: "Çıkış yap" })).toBeInTheDocument();
  });
});
