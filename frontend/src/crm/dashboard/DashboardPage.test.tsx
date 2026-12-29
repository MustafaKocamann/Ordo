import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../../auth";
import { DASHBOARD, fakeServer, renderApp, status, WARM_UP } from "../testing";

// The first whole-app render in a file pays for loading every screen and the first navigation, about
// 0.8 s that none of the tests is about. It's paid here, outside the 1 s a test gets.
beforeAll(async () => {
  fakeServer();
  renderApp("/");
  await screen.findByTestId("revenue-won", undefined, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  user = userEvent.setup({ delay: null });
});
afterEach(() => vi.unstubAllGlobals());

describe("DashboardPage", () => {
  it("shows the period's revenue, key figures, follow-ups and recent activity", async () => {
    fakeServer();
    renderApp("/");
    expect(await screen.findByTestId("revenue-won")).toHaveTextContent("6,600");
    expect(screen.getByTestId("win-rate")).toHaveTextContent("65%");
    expect(screen.getByText("11 won, 6 lost")).toBeInTheDocument();
    expect(screen.getByText("2 open deals, 1 running late")).toBeInTheDocument();
    expect(screen.getByTestId("overdue-count")).toHaveTextContent("1");
    expect(screen.getByText("1 more due today")).toBeInTheDocument();
    const followUps = screen.getByRole("region", { name: "Follow-ups" });
    expect(within(followUps).getByRole("heading", { name: /Overdue/ })).toBeInTheDocument();
    expect(within(followUps).getByRole("heading", { name: /Due today/ })).toBeInTheDocument();
    expect(within(followUps).getByRole("heading", { name: /Upcoming/ })).toBeInTheDocument();
    const recent = screen.getByRole("region", { name: "Recent activity" });
    expect(within(recent).getByText("Deleted deal")).toBeInTheDocument();
    expect(within(recent).getAllByText("Ayşe Demir")).toHaveLength(3);
  });

  it("shows who logged each recent activity, or that it is sample data", async () => {
    fakeServer({
      "GET /dashboard": {
        ...DASHBOARD,
        recent: [DASHBOARD.recent[0], { ...DASHBOARD.recent[0], id: 7, created_by_name: null }],
      },
    });
    renderApp("/");
    const rows = await screen.findAllByTestId("recent-item");
    expect(within(rows[0]).getByText("Ayşe Demir")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Sample data")).toBeInTheDocument();
  });

  it("asks for the chosen period and keeps it in the address", async () => {
    const requests = fakeServer();
    const router = renderApp("/");
    await screen.findByTestId("revenue-won");
    await user.click(screen.getByRole("radio", { name: "Last 6 months" }));
    await vi.waitFor(() =>
      expect(requests.map((r) => r.path)).toContain("/dashboard?period=last_6_months"),
    );
    expect(router.state.location.search).toBe("?period=last_6_months");
    await user.click(screen.getByRole("radio", { name: "Last 12 months" }));
    await vi.waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("says so when nothing was closed, nothing is due and nothing was logged", async () => {
    fakeServer({
      "GET /dashboard": {
        ...DASHBOARD,
        deals_won: 0,
        deals_lost: 0,
        win_rate_percent: null,
        open: { ...DASHBOARD.open, count: 0, late_count: 0 },
        follow_ups: { overdue: [], today: [], upcoming: [] },
        overdue_count: 0,
        recent: [],
      },
    });
    renderApp("/");
    expect(await screen.findByText("No deals closed in this period")).toBeInTheDocument();
    expect(screen.getByTestId("win-rate")).toHaveTextContent("–");
    expect(screen.getByText("0 open deals")).toBeInTheDocument();
    expect(screen.getByText("None due today")).toBeInTheDocument();
    expect(screen.getByText("No follow-ups due. You're up to date.")).toBeInTheDocument();
    expect(screen.getByText("Nothing logged yet.")).toBeInTheDocument();
    // With nothing at all yet, the chart offers a second way to add the first deal.
    expect(screen.getAllByRole("button", { name: "New deal" })).toHaveLength(2);
  });

  it("opens the new deal form", async () => {
    fakeServer();
    renderApp("/");
    await screen.findByTestId("revenue-won");
    await user.click(screen.getByRole("button", { name: "New deal" }));
    expect(await screen.findByRole("dialog", { name: "New deal" })).toBeInTheDocument();
  });

  it("shows the load error when the dashboard can't be read", async () => {
    fakeServer({
      "GET /dashboard": status(500, { error: { code: "x", message: "Broken", fields: {} } }),
    });
    renderApp("/");
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
  });
});
