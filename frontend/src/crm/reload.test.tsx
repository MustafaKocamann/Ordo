// Coming back to the tab loads a record page again. What's typed in its open form stays, whether
// the new answer has a teammate's change in it or the reload fails for a moment.
import { focusManager } from "@tanstack/react-query";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { fakeServer, REPLIES, renderApp, status } from "./testing";

afterEach(() => focusManager.setFocused(undefined));

const PAGES = [
  { what: "deal", path: "/deals/101" },
  { what: "contact", path: "/contacts/11" },
  { what: "organization", path: "/organizations/1" },
];

/** The record as the server first gives it, then `later` for every reload. */
function answers(path: string, later: (first: { name: string }) => unknown) {
  const first = REPLIES[`GET ${path}`] as { name: string };
  let calls = 0;
  return { first, reply: () => (++calls === 1 ? first : later(first)) };
}

async function comeBackToTheTab() {
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

describe.each(PAGES)("the $what page", ({ what, path }) => {
  async function typeInTheOpenForm() {
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: `Edit ${what}` });
    const name = within(dialog).getByLabelText(/^Name/);
    await userEvent.clear(name);
    await userEvent.type(name, "My draft");
    return name;
  }

  it("keeps what's typed when a teammate's change loads", async () => {
    const { reply } = answers(path, (first) => ({ ...first, name: "Teammate's save" }));
    fakeServer({ [`GET ${path}`]: reply });
    renderApp(path);
    const name = await typeInTheOpenForm();

    await comeBackToTheTab();
    expect(await screen.findByText("Teammate's save", { selector: "h1" })).toBeInTheDocument();
    expect(name).toHaveValue("My draft");
  });

  it("keeps the page and what's typed when the reload fails", async () => {
    const failed = status(500, { error: { code: "x", message: "x", fields: {} } });
    const { first, reply } = answers(path, () => failed);
    fakeServer({ [`GET ${path}`]: reply });
    renderApp(path);
    const name = await typeInTheOpenForm();

    await comeBackToTheTab();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    expect(screen.getByText(first.name, { selector: "h1" })).toBeInTheDocument();
    expect(name).toHaveValue("My draft");
  });
});

// The other screens keep what they show too, when loading again fails for a moment.
const SCREENS = [
  { what: "deals list", path: "/deals", endpoint: "/deals", shown: "Alpha order" },
  { what: "contacts list", path: "/contacts", endpoint: "/contacts", shown: "Ann Alpha" },
  {
    what: "organizations list",
    path: "/organizations",
    endpoint: "/organizations",
    shown: "Alpha Supply",
  },
  { what: "pipeline", path: "/pipeline", endpoint: "/deals", shown: "Alpha order" },
  { what: "dashboard", path: "/", endpoint: "/dashboard", shown: "11 won, 6 lost" },
  { what: "timeline", path: "/deals/101", endpoint: "/activities", shown: "Called about pricing" },
  {
    what: "company settings",
    path: "/settings/company",
    endpoint: "/company/members",
    shown: "sam@ordo.local",
  },
];

describe.each(SCREENS)("the $what", ({ path, endpoint, shown }) => {
  it("keeps what it shows when the reload fails", async () => {
    const failed = status(500, { error: { code: "x", message: "x", fields: {} } });
    const first = REPLIES[`GET ${endpoint}`];
    let calls = 0;
    fakeServer({ [`GET ${endpoint}`]: () => (++calls === 1 ? first : failed) });
    renderApp(path);
    expect((await screen.findAllByText(shown)).length).toBeGreaterThan(0);

    await comeBackToTheTab();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls).toBeGreaterThan(1);
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    expect(screen.getAllByText(shown).length).toBeGreaterThan(0);
  });
});

it("shows a deal a teammate deleted as not found when the page loads it again", async () => {
  const gone = status(404, { error: { code: "not_found", message: "Not found", fields: {} } });
  const { reply } = answers("/deals/101", () => gone);
  fakeServer({ "GET /deals/101": reply });
  renderApp("/deals/101");
  await screen.findByRole("button", { name: "Edit" });

  await comeBackToTheTab();
  expect(await screen.findByText("It may have been deleted.")).toBeInTheDocument();
});
