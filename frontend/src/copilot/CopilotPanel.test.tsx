import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import { DEALS, fakeServer, renderApp, status, WARM_UP } from "../crm/testing";
import { applyLanguage } from "../i18n";
import { scriptModel } from "./testing";

// The first whole-app render in a file pays for loading every screen's code; it's paid here.
beforeAll(async () => {
  fakeServer();
  renderApp("/nowhere");
  await screen.findByRole("heading", { level: 1, name: "Page not found" }, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
  applyLanguage("en");
});

const user = userEvent.setup();
const button = () => screen.findByRole("button", { name: "Copilot" });
const panel = () => screen.findByRole("complementary", { name: "Copilot" });

async function openPanel(path = "/nowhere", script: Parameters<typeof scriptModel>[0] = []) {
  const model = scriptModel(script);
  const requests = fakeServer({
    "POST /deals/101/move": { deal: { ...DEALS[0], stage: "negotiation" }, columns: {} },
    ...model.replies,
  });
  const router = renderApp(path);
  await user.click(await button());
  return { model, requests, router, panel: await panel() };
}

describe("the Copilot button", () => {
  it("opens and closes the panel, says whether it's open, and opening moves focus to the box", async () => {
    fakeServer();
    renderApp("/nowhere");
    const copilot = await button();
    expect(copilot).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("complementary", { name: "Copilot" })).toBeNull();
    await user.click(copilot);
    expect(await panel()).toBeInTheDocument();
    expect(copilot).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Ask Copilot" })).toHaveFocus());
    await user.click(copilot);
    expect(screen.queryByRole("complementary", { name: "Copilot" })).toBeNull();
    expect(copilot).toHaveAttribute("aria-expanded", "false");
  });

  it("sits in the top bar just left of the user menu", async () => {
    fakeServer();
    renderApp("/nowhere");
    const right = await screen.findByTestId("top-bar-right");
    const buttons = within(right).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([
      "Copilot",
      "Account menu",
    ]);
  });
});

describe("the panel", () => {
  it("shows the empty state, whose three examples fill the box", async () => {
    const { panel } = await openPanel();
    expect(
      within(panel).getByText(
        "Ask about your deals, contacts, organizations and billing, or ask for a change.",
      ),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText(
        "Copilot sends what it reads to an outside model through OpenRouter. Check its answers before you rely on them.",
      ),
    ).toBeInTheDocument();
    for (const example of [
      "Which deals closed this month?",
      "Which follow-ups are overdue?",
      "Which open deals are late?",
    ]) {
      await user.click(within(panel).getByRole("button", { name: example }));
      expect(within(panel).getByRole("textbox", { name: "Ask Copilot" })).toHaveValue(example);
    }
  });

  it("Enter sends, Shift+Enter starts a new line, and the conversation shows tools and the answer", async () => {
    const { panel, model } = await openPanel("/nowhere", [
      { calls: [{ name: "get_deal", args: { id: 101 } }] },
      { content: "It's at **New**." },
    ]);
    const box = within(panel).getByRole("textbox", { name: "Ask Copilot" });
    await user.type(box, "Where is{Shift>}{Enter}{/Shift}the Alpha order?");
    expect(box).toHaveValue("Where is\nthe Alpha order?");
    expect(model.steps).toHaveLength(0);
    await user.keyboard("{Enter}");
    expect(await within(panel).findByText("New")).toBeInTheDocument();
    expect(
      within(panel).getByText("Where is\nthe Alpha order?", { normalizer: (s) => s }),
    ).toBeInTheDocument();
    expect(box).toHaveValue("");
    const link = within(panel).getByRole("link", { name: "Read deal Alpha order" });
    expect(link).toHaveAttribute("href", "/deals/101");
    expect(model.steps[0].messages).toEqual([
      { role: "user", content: "Where is\nthe Alpha order?" },
    ]);
  });

  it("a tool line's link opens the record beside the panel", async () => {
    const { panel, router } = await openPanel("/nowhere", [
      { calls: [{ name: "get_deal", args: { id: 101 } }] },
      { content: "Here." },
    ]);
    await user.type(within(panel).getByRole("textbox", { name: "Ask Copilot" }), "Alpha{Enter}");
    await user.click(await within(panel).findByRole("link", { name: "Read deal Alpha order" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/deals/101"));
    expect(await screen.findByRole("complementary", { name: "Copilot" })).toBeInTheDocument();
  });

  it("stays open with its conversation across pages", async () => {
    const { panel: shown } = await openPanel("/nowhere", [{ content: "Hello there." }]);
    await user.type(within(shown).getByRole("textbox", { name: "Ask Copilot" }), "Hi{Enter}");
    expect(await within(shown).findByText("Hello there.")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Organizations" }));
    await screen.findByRole("heading", { level: 1, name: "Organizations" });
    expect(within(await panel()).getByText("Hello there.")).toBeInTheDocument();
  });

  it("is closed and empty after a refresh", async () => {
    const { panel } = await openPanel("/nowhere", [{ content: "Hello there." }]);
    await user.type(within(panel).getByRole("textbox", { name: "Ask Copilot" }), "Hi{Enter}");
    await within(panel).findByText("Hello there.");
    cleanup();
    renderApp("/nowhere");
    await user.click(await button());
    expect(
      within(await screen.findByRole("complementary", { name: "Copilot" })).queryByText(
        "Hello there.",
      ),
    ).toBeNull();
  });

  it("is gone after signing out", async () => {
    const { panel } = await openPanel("/nowhere", [{ content: "Hello there." }]);
    await user.type(within(panel).getByRole("textbox", { name: "Ask Copilot" }), "Hi{Enter}");
    await within(panel).findByText("Hello there.");
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Sign in to Ordo" })).toBeInTheDocument();
    expect(screen.queryByText("Hello there.")).toBeNull();
    expect(screen.queryByTestId("copilot-live")).toBeNull();
  });

  it("Esc anywhere in the panel closes it and gives focus back to the button", async () => {
    const { panel } = await openPanel();
    within(panel).getByRole("button", { name: "New conversation" }).focus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary", { name: "Copilot" })).toBeNull();
    expect(await button()).toHaveFocus();
  });

  it("× closes it and gives focus back to the button", async () => {
    const { panel } = await openPanel();
    await user.click(within(panel).getByRole("button", { name: "Close Copilot" }));
    expect(screen.queryByRole("complementary", { name: "Copilot" })).toBeNull();
    expect(await button()).toHaveFocus();
  });

  it("Esc in a page's dialog leaves the panel open", async () => {
    fakeServer(scriptModel([]).replies);
    renderApp("/contacts");
    await user.click(await button());
    await panel();
    await user.click(await screen.findByRole("button", { name: "New contact" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("textbox", { name: /Name/ })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("complementary", { name: "Copilot" })).toBeInTheDocument();
  });

  it("a card's heading takes the focus, never Confirm, and Confirm moves the deal", async () => {
    const { panel, requests } = await openPanel("/nowhere", [
      { calls: [{ name: "move_deal", args: { deal_id: 101, stage: "negotiation" } }] },
      { content: "Done." },
    ]);
    await user.type(within(panel).getByRole("textbox", { name: "Ask Copilot" }), "Move it{Enter}");
    const heading = await within(panel).findByRole("heading", { name: "Move this deal?" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(requests.some((r) => r.path.endsWith("/move"))).toBe(false);
    await user.click(within(panel).getByRole("button", { name: "Confirm" }));
    expect(await within(panel).findByText("Confirmed")).toBeInTheDocument();
    expect(requests.filter((r) => r.path.endsWith("/move"))).toHaveLength(1);
    expect(
      within(panel).getByRole("link", { name: "Moved Alpha order to Negotiation" }),
    ).toBeInTheDocument();
  });

  for (const button of ["Confirm", "Cancel"])
    it(`after ${button} by keyboard, focus stays on the card, not the page`, async () => {
      const { panel } = await openPanel("/nowhere", [
        { calls: [{ name: "move_deal", args: { deal_id: 101, stage: "negotiation" } }] },
        { content: "All right." },
      ]);
      await user.type(
        within(panel).getByRole("textbox", { name: "Ask Copilot" }),
        "Move it{Enter}",
      );
      const heading = await within(panel).findByRole("heading", { name: "Move this deal?" });
      await waitFor(() => expect(heading).toHaveFocus());
      within(panel).getByRole("button", { name: button }).focus();
      await user.keyboard("{Enter}");
      await within(panel).findByText(button === "Confirm" ? "Confirmed" : "Cancelled");
      await within(panel).findByText("All right.");
      expect(heading).toHaveFocus();
    });

  it("announces each tool line, card and answer in a live region", async () => {
    const { panel } = await openPanel("/nowhere", [
      { calls: [{ name: "search", args: { q: "alpha" } }] },
      { content: "Found it." },
    ]);
    const live = screen.getByTestId("copilot-live");
    expect(live).toHaveAttribute("aria-live", "polite");
    await user.type(
      within(panel).getByRole("textbox", { name: "Ask Copilot" }),
      "Find alpha{Enter}",
    );
    await waitFor(() => expect(live).toHaveTextContent("Found it."));
  });

  it("shows Stop while it works, which ends the question", async () => {
    const { panel } = await openPanel();
    vi.unstubAllGlobals();
    fakeServer({ "POST /copilot/step": new Promise(() => {}) });
    await user.type(within(panel).getByRole("textbox", { name: "Ask Copilot" }), "Slow{Enter}");
    expect(await within(panel).findByText("Working…")).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Stop" }));
    expect(await within(panel).findByText("Stopped.")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Send" })).toBeInTheDocument();
  });

  it("shows an error with Try again, which keeps the conversation", async () => {
    const message =
      "Copilot has reached the model's request limit. Wait a minute and try again. If it keeps happening, today's limit is used up.";
    const { panel } = await openPanel("/nowhere", [
      status(429, { error: { code: "copilot_limit", message, fields: {} } }),
      { content: "Back." },
    ]);
    await user.type(within(panel).getByRole("textbox", { name: "Ask Copilot" }), "Hi{Enter}");
    expect(await within(panel).findByText(message)).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Try again" }));
    expect(await within(panel).findByText("Back.")).toBeInTheDocument();
    expect(within(panel).getByText("Hi")).toBeInTheDocument();
    expect(within(panel).queryByText(message)).toBeNull();
  });

  it("shows a conversation too long without a Try again, which would send it again", async () => {
    const message = "This conversation is too long. Start a new one.";
    const { panel } = await openPanel("/nowhere", [
      status(422, { error: { code: "copilot_too_long", message, fields: {} } }),
    ]);
    await user.type(within(panel).getByRole("textbox", { name: "Ask Copilot" }), "Hi{Enter}");
    expect(await within(panel).findByText(message)).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Try again" })).toBeNull();
    expect(within(panel).getByRole("button", { name: "New conversation" })).toBeInTheDocument();
  });

  it("New conversation clears it", async () => {
    const { panel } = await openPanel("/nowhere", [{ content: "Hello there." }]);
    await user.type(within(panel).getByRole("textbox", { name: "Ask Copilot" }), "Hi{Enter}");
    await within(panel).findByText("Hello there.");
    await user.click(within(panel).getByRole("button", { name: "New conversation" }));
    expect(within(panel).queryByText("Hello there.")).toBeNull();
    expect(
      within(panel).getByText(
        "Ask about your deals, contacts, organizations and billing, or ask for a change.",
      ),
    ).toBeInTheDocument();
  });

  it("without a key, says Copilot isn't set up in place of the box", async () => {
    fakeServer({ "GET /copilot": { available: false, model: null } });
    renderApp("/nowhere");
    await user.click(await button());
    const shown = await panel();
    expect(
      await within(shown).findByText(
        "Copilot isn't set up. Add OPENROUTER_API_KEY to the server's settings.",
      ),
    ).toBeInTheDocument();
    expect(within(shown).queryByRole("textbox")).toBeNull();
    expect(
      within(shown).queryByRole("button", { name: "Which deals closed this month?" }),
    ).toBeNull();
  });
});

describe("in Turkish", () => {
  it("has no English left", async () => {
    applyLanguage("tr");
    fakeServer(scriptModel([]).replies);
    renderApp("/nowhere");
    await user.click(await screen.findByRole("button", { name: "Copilot" }));
    const shown = await screen.findByRole("complementary", { name: "Copilot" });
    expect(within(shown).getByRole("textbox", { name: "Copilot'a sorun" })).toBeInTheDocument();
    expect(within(shown).getByRole("button", { name: "Gönder" })).toBeInTheDocument();
    expect(within(shown).getByRole("button", { name: "Yeni sohbet" })).toBeInTheDocument();
    const english = [
      "Ask",
      "Send",
      "New conversation",
      "Close",
      "Which",
      "deals",
      "sends what it reads",
      "Check its answers",
      "organizations",
    ];
    const text = `${shown.textContent} ${[...shown.querySelectorAll("[aria-label],[placeholder]")]
      .map((e) => `${e.getAttribute("aria-label")} ${e.getAttribute("placeholder")}`)
      .join(" ")}`;
    for (const word of english) expect(text, word).not.toContain(word);
  });

  it("asks in Turkish and shows the scripted Turkish answer", async () => {
    applyLanguage("tr");
    const { replies, steps } = scriptModel([{ content: "Bu ay 4 fırsat kazanıldı." }]);
    fakeServer(replies);
    renderApp("/nowhere");
    await user.click(await screen.findByRole("button", { name: "Copilot" }));
    const shown = await screen.findByRole("complementary", { name: "Copilot" });
    await user.type(
      within(shown).getByRole("textbox", { name: "Copilot'a sorun" }),
      "Which deals closed this month?{Enter}",
    );
    expect(await within(shown).findByText("Bu ay 4 fırsat kazanıldı.")).toBeInTheDocument();
    await act(async () => {});
    expect(steps[0].language).toBe("tr");
  });
});
