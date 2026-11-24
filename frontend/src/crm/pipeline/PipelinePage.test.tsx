import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEALS, fakeServer, renderApp, STAGES, status } from "../testing";

const BOARD = [
  { ...DEALS[0], next_follow_up: "2026-11-20" },
  { ...DEALS[1], id: 202, name: "Beta refill", position: 1, last_activity_on: "2026-10-01" },
  { ...DEALS[1], stage: "won", name: "Beta won" },
  {
    ...DEALS[0],
    id: 102,
    stage: "proposal",
    name: "Late one",
    is_late: true,
    close_date: "2026-11-05",
  },
];

// jsdom has no layout: columns side by side, 200px apart, and cards stacked in each.
function layOut() {
  const rect = (x: number, y: number, width: number, height: number) =>
    ({
      x,
      y,
      left: x,
      top: y,
      width,
      height,
      right: x + width,
      bottom: y + height,
      toJSON: () => ({}),
    }) as DOMRect;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const column = this.closest("section[data-stage]");
    if (!column) return rect(0, 0, 0, 0);
    const x = STAGES.findIndex((s) => s.key === column.getAttribute("data-stage")) * 200;
    const card = this.closest("li");
    if (!card) return rect(x, 50, 180, 600);
    const row = [...card.parentElement!.children].indexOf(card);
    return rect(x + 10, 60 + row * 80, 160, 70);
  });
}

const card = (name: string) =>
  screen.getAllByTestId("deal-card").find((c) => c.textContent?.includes(name))!;

let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  user = userEvent.setup({ delay: null });
  layOut();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PipelinePage", () => {
  it("shows a column per stage with its deals and the board totals", async () => {
    fakeServer({ "GET /deals": BOARD });
    renderApp("/pipeline");
    const column = await screen.findByRole("list", { name: "New deals" });
    expect(within(column).getAllByTestId("deal-card")).toHaveLength(2);
    expect(screen.getByRole("list", { name: "Qualified deals" })).toHaveTextContent(
      "No deals in Qualified.",
    );
    expect(card("Late one")).toHaveTextContent(/Late · \d+ days/);
  });

  it("opens a deal on click and on Enter", async () => {
    fakeServer({ "GET /deals": BOARD });
    const router = renderApp("/pipeline");
    await screen.findByRole("list", { name: "New deals" });
    await user.click(card("Alpha order"));
    expect(router.state.location.pathname).toBe("/deals/101");
    await router.navigate("/pipeline");
    await screen.findByRole("list", { name: "New deals" });
    // A route change moves focus to the heading; focusing the card before that would lose it.
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
    card("Beta refill").focus();
    await user.keyboard("{Enter}");
    expect(router.state.location.pathname).toBe("/deals/202");
  });

  it("adds a deal straight into a stage", async () => {
    fakeServer({ "GET /deals": BOARD });
    renderApp("/pipeline");
    await user.click(await screen.findByRole("button", { name: "Add deal in Qualified" }));
    expect(await screen.findByRole("dialog", { name: "New deal" })).toBeInTheDocument();
  });

  it("cancels a keyboard move with Escape and saves nothing", async () => {
    const requests = fakeServer({ "GET /deals": BOARD });
    renderApp("/pipeline");
    await screen.findByRole("list", { name: "New deals" });
    card("Alpha order").focus();
    await user.keyboard(" ");
    await user.keyboard("{Escape}");
    expect(
      await screen.findByText(/Cancelled. Alpha order is back where it was./),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });

  it("shows the load error when the deals can't be read", async () => {
    fakeServer({ "GET /deals": status(500, { error: { code: "x", message: "x", fields: {} } }) });
    renderApp("/pipeline");
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
  });
});
