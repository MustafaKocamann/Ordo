import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent, { PointerEventsCheckLevel } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onAccountChange, signOut } from "../auth";
import { DEALS, fakeServer, localSignIn, renderApp, REPLIES, status } from "../crm/testing";
import { applyLanguage } from "../i18n";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  applyLanguage("en");
});

// No pause between keystrokes, and no check of every ancestor's style before each click: both
// cost time on a whole-app page, and a test has under a second.
const user = userEvent.setup({ delay: null, pointerEventsCheck: PointerEventsCheckLevel.Never });

const emailBox = () => screen.getByLabelText(/^Email/);
const passwordBox = () => screen.getByLabelText(/^Password/);
const signInButton = () => screen.getByRole("button", { name: "Sign in" });

/** Fills both fields the way a password manager does, in one go each, and presses Sign in. */
async function signInAs(email: string, password = "ordo-local") {
  await screen.findByRole("heading", { name: "Sign in to Ordo" });
  await user.click(emailBox());
  await user.paste(email);
  await user.click(passwordBox());
  await user.paste(password);
  await user.click(signInButton());
}

/**
 * Presses Sign in and waits, inside act(), until the person has changed. Outside act(), React
 * holds back the screen that was waiting for the stages for 300 ms after its loading state.
 */
async function pressSignInUntilSignedIn() {
  await act(
    () =>
      new Promise<void>((resolve) => {
        const stop = onAccountChange(() => {
          stop();
          resolve();
        });
        fireEvent.click(signInButton());
      }),
  );
}

describe("sign-in screen", () => {
  it("shows at any address when signed out, with only /health asked for", async () => {
    const requests = fakeServer();
    renderApp("/deals", { signedIn: false });
    expect(await screen.findByRole("heading", { name: "Sign in to Ordo" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).toBeNull();
    await waitFor(() => expect(emailBox()).toHaveFocus());
    expect(emailBox()).toHaveAttribute("autocomplete", "username");
    expect(passwordBox()).toHaveAttribute("autocomplete", "current-password");
    expect(requests.map((r) => `${r.method} ${r.path}`)).toEqual(["GET /health"]);
  });

  it("opens the same address after signing in, with focus on the page's heading", async () => {
    fakeServer();
    const router = renderApp("/nowhere", { signedIn: false });
    await signInAs("ayse@ordo.local");
    const heading = await screen.findByText("Page not found", { selector: "h1" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(router.state.location.pathname).toBe("/nowhere");
  });

  it("moves focus to the heading after signing in, however long the page's data takes", async () => {
    let answer: (deal: unknown) => void = () => {};
    fakeServer({ "GET /deals/101": new Promise((resolve) => (answer = resolve)) });
    renderApp("/deals/101", { signedIn: false });
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    await signInAs("ayse@ordo.local");
    await screen.findByRole("navigation", { name: "Sections" });
    await act(async () => vi.advanceTimersByTime(3000));

    await act(async () => answer(REPLIES["GET /deals/101"]));
    const heading = await screen.findByText("Alpha order", { selector: "h1" });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("keeps the email and clears the password when it's wrong", async () => {
    fakeServer();
    renderApp("/deals", { signedIn: false });
    await signInAs("ayse@ordo.local", "nope");
    expect(await screen.findByText("Wrong email or password.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Wrong email or password.");
    expect(emailBox()).toHaveValue("ayse@ordo.local");
    expect(passwordBox()).toHaveValue("");
    expect(passwordBox()).toHaveFocus();
  });

  it("says when the sign-in service can't be reached", async () => {
    fakeServer({ "POST /local/sign-in": status(502, "") });
    renderApp("/deals", { signedIn: false });
    await signInAs("ayse@ordo.local");
    expect(
      await screen.findByText(
        "Ordo can't reach the sign-in service. Check your connection and try again.",
      ),
    ).toBeInTheDocument();
  });

  it("checks both fields, never disables the button, and ignores presses while signing in", async () => {
    let release = () => {};
    const requests = fakeServer({
      "POST /local/sign-in": (request: Parameters<typeof localSignIn>[0]) =>
        new Promise((resolve) => (release = () => resolve(localSignIn(request)))),
    });
    renderApp("/nowhere", { signedIn: false });
    await screen.findByRole("heading", { name: "Sign in to Ordo" });
    const button = screen.getByRole("button", { name: "Sign in" });
    await user.click(button);
    expect(await screen.findByText("Enter your email")).toBeInTheDocument();
    expect(screen.getByText("Enter your password")).toBeInTheDocument();
    expect(button).toBeEnabled();
    expect(emailBox()).toHaveFocus();

    await user.type(emailBox(), "ayse@ordo.local");
    await user.type(passwordBox(), "ordo-local");
    await user.click(button);
    expect(await screen.findByRole("button", { name: "Signing in…" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Signing in…" }));
    act(() => release());
    expect(await screen.findByText("Page not found", { selector: "h1" })).toBeInTheDocument();
    expect(requests.filter((r) => r.path === "/local/sign-in")).toHaveLength(1);
  });

  it("goes back to the sign-in screen on a 401 from a save, with no deal left on the page", async () => {
    const ended = { error: { code: "unauthorized", message: "Sign in to continue.", fields: {} } };
    fakeServer({ "POST /deals/101/move": status(401, ended) });
    renderApp("/deals/101");
    await user.selectOptions(await screen.findByLabelText("Move to stage"), "qualified");
    expect(await screen.findByRole("heading", { name: "Sign in to Ordo" })).toBeInTheDocument();
    expect(screen.queryByText(/Alpha order/)).toBeNull();
  });

  it("shows the next person only their own replies, nothing kept from before", async () => {
    let releaseSam = () => {};
    const samsDeal = { ...DEALS[0], name: "Sam's order" };
    const requests = fakeServer({
      "GET /deals/101": ({ token }: { token: string | null }) =>
        token === "token-sam"
          ? new Promise((resolve) => (releaseSam = () => resolve(samsDeal)))
          : DEALS[0],
      "GET /activities": [],
    });
    renderApp("/deals/101");
    // The page's heading by its tag: a role query reads the whole page on every change it waits on.
    expect(await screen.findByText("Alpha order", { selector: "h1" })).toBeInTheDocument();
    await act(() => signOut());
    await waitFor(() => expect(emailBox()).toHaveFocus());
    await user.paste("sam@ordo.local");
    await user.click(passwordBox());
    await user.paste("ordo-local");
    await pressSignInUntilSignedIn();
    await waitFor(() =>
      expect(requests.some((r) => r.path === "/deals/101" && r.token === "token-sam")).toBe(true),
    );
    expect(screen.queryByText(/Alpha order/)).toBeNull();
    act(() => releaseSam());
    expect(await screen.findByText("Sam's order", { selector: "h1" })).toBeInTheDocument();
    expect(screen.queryByText(/Alpha order/)).toBeNull();
  });

  it("says first that the server can't be reached", async () => {
    fakeServer({ "GET /health": status(502, "") });
    renderApp("/deals", { signedIn: false });
    expect(await screen.findByText(/Ordo can't reach its server/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sign in to Ordo" })).toBeNull();
  });

  it("is in Turkish when Turkish is chosen", async () => {
    applyLanguage("tr");
    fakeServer();
    renderApp("/deals", { signedIn: false });
    expect(await screen.findByRole("heading", { name: "Ordo'ya giriş yapın" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^E-posta/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Parola/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Giriş yap" }));
    expect(await screen.findByText("E-postanızı girin")).toBeInTheDocument();
    expect(screen.getByText("Parolanızı girin")).toBeInTheDocument();
  });
});
