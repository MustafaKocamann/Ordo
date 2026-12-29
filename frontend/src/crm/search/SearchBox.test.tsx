import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../../auth";
import { applyLanguage } from "../../i18n";
import { fakeServer, renderApp, WARM_UP } from "../testing";

const FOUND = {
  organizations: [{ id: 1, name: "Northgate Supply", hint: "Wholesale" }],
  contacts: [{ id: 12, name: "Nora North", hint: "Northgate Supply" }],
  deals: [{ id: 101, name: "North wing order", hint: "Northgate Supply" }],
};
const NOTHING = { organizations: [], contacts: [], deals: [] };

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
  vi.unstubAllGlobals();
  applyLanguage("en");
});

const box = () =>
  screen.findByRole("combobox", { name: "Search organizations, contacts and deals" });

describe("SearchBox", () => {
  it("shows a group per kind, each hit with its hint", async () => {
    fakeServer({ "GET /search": FOUND });
    renderApp("/nowhere");
    await user.type(await box(), "no");
    const list = await screen.findByRole("listbox");
    for (const [group, option] of [
      ["Organizations", "Northgate SupplyWholesale"],
      ["Contacts", "Nora NorthNorthgate Supply"],
      ["Deals", "North wing orderNorthgate Supply"],
    ]) {
      const options = within(within(list).getByRole("group", { name: group })).getAllByRole(
        "option",
      );
      expect(options.map((o) => o.textContent)).toEqual([option]);
    }
  });

  it("opens the second result on ArrowDown twice and Enter, and clears the box", async () => {
    fakeServer({ "GET /search": FOUND });
    const router = renderApp("/nowhere");
    await user.type(await box(), "no");
    const list = await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(within(list).getByRole("option", { name: /Nora North/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.keyboard("{Enter}");
    expect(router.state.location.pathname).toBe("/contacts/12");
    expect(await box()).toHaveValue("");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("doesn't open a result of the previous text while the new one is still being searched", async () => {
    let answerNor: (results: unknown) => void = () => {};
    const requests = fakeServer({
      "GET /search": ({ path }: { path: string }) =>
        path.endsWith("q=no") ? FOUND : new Promise((resolve) => (answerNor = resolve)),
    });
    const router = renderApp("/nowhere");
    const input = await box();
    await user.type(input, "no");
    await screen.findByRole("listbox");
    await user.type(input, "r");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(router.state.location.pathname).toBe("/nowhere");
    await vi.waitFor(() => expect(requests.some((r) => r.path.endsWith("q=nor"))).toBe(true));
    await user.keyboard("{Enter}");
    expect(router.state.location.pathname).toBe("/nowhere");

    answerNor({ ...NOTHING, contacts: FOUND.contacts });
    await vi.waitFor(() => expect(screen.queryByRole("option", { name: /Wholesale/ })).toBeNull());
    await user.keyboard("{ArrowDown}{Enter}");
    expect(router.state.location.pathname).toBe("/contacts/12");
  });

  it("doesn't underline what is typed as a misspelling", async () => {
    fakeServer();
    renderApp("/nowhere");
    expect(await box()).toHaveAttribute("spellcheck", "false");
  });

  it("says so when nothing matches", async () => {
    fakeServer({ "GET /search": NOTHING });
    renderApp("/nowhere");
    await user.type(await box(), "zzz");
    expect(await screen.findByText('No matches for "zzz".')).toBeInTheDocument();
  });

  it("doesn't say nothing matches the new text before it has been searched", async () => {
    let answerZzza: (results: unknown) => void = () => {};
    const requests = fakeServer({
      "GET /search": ({ path }: { path: string }) =>
        path.endsWith("q=zzz") ? NOTHING : new Promise((resolve) => (answerZzza = resolve)),
    });
    renderApp("/nowhere");
    const input = await box();
    await user.type(input, "zzz");
    expect(await screen.findByText('No matches for "zzz".')).toBeInTheDocument();
    await user.type(input, "a");
    expect(screen.queryByText('No matches for "zzza".')).toBeNull();
    await vi.waitFor(() => expect(requests.some((r) => r.path.endsWith("q=zzza"))).toBe(true));
    expect(screen.queryByText('No matches for "zzza".')).toBeNull();

    answerZzza(NOTHING);
    expect(await screen.findByText('No matches for "zzza".')).toBeInTheDocument();
  });

  it("closes the results on Esc, and clears the box on a second Esc", async () => {
    fakeServer({ "GET /search": FOUND });
    renderApp("/nowhere");
    const input = await box();
    await user.type(input, "north");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(input).toHaveValue("north");
    await user.keyboard("{Escape}");
    expect(input).toHaveValue("");
  });

  it("sends the query as typed", async () => {
    const requests = fakeServer({ "GET /search": NOTHING });
    renderApp("/nowhere");
    await user.type(await box(), "Çelik");
    await screen.findByText('No matches for "Çelik".');
    const sent = requests.filter((r) => r.path.startsWith("/search")).map((r) => r.path);
    expect(sent.at(-1)).toBe(`/search?q=${encodeURIComponent("Çelik")}`);
  });

  it("is focused by Ctrl+K from a page, and not while a dialog is open", async () => {
    fakeServer();
    renderApp("/deals");
    const input = await box();
    await screen.findByRole("link", { name: "Alpha order" });
    await user.keyboard("{Control>}k{/Control}");
    expect(input).toHaveFocus();

    await user.click(screen.getAllByRole("button", { name: "New deal" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "New deal" });
    await user.keyboard("{Control>}k{/Control}");
    expect(input).not.toHaveFocus();
    expect(dialog).toBeInTheDocument();
  });

  it("reads in Turkish", async () => {
    applyLanguage("tr");
    fakeServer({ "GET /search": NOTHING });
    renderApp("/nowhere");
    await user.type(
      await screen.findByRole("combobox", { name: "Kuruluş, kişi ve fırsat arayın" }),
      "zzz",
    );
    expect(await screen.findByText('Eşleşen kayıt yok: "zzz"')).toBeInTheDocument();
  });
});
