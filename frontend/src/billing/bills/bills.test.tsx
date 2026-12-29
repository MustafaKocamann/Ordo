import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../../auth";
import {
  askedAfterDelete,
  confirmDeleteByKeyboard,
  fakeServer,
  listShown,
  losing,
  renderApp,
  rowAction,
  status,
  WARM_UP,
} from "../../crm/testing";
import { bill, BILLING_REPLIES, BILLS } from "../testing";
import { readShow, shows } from "./api";

beforeAll(async () => {
  fakeServer(BILLING_REPLIES);
  renderApp("/bills");
  await screen.findByRole("link", { name: "ASM-1" }, WARM_UP);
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

const serve = (replies: Record<string, unknown> = {}) =>
  fakeServer({ ...BILLING_REPLIES, ...replies });
const filter = () => screen.getByRole("radiogroup", { name: "Show" });

describe("the bills filter", () => {
  it("reads the address, All when it names nothing it knows", () => {
    expect(readShow("overdue")).toBe("overdue");
    expect(readShow("paid")).toBe("paid");
    expect(readShow("nonsense")).toBe("all");
    expect(readShow(null)).toBe("all");
  });

  it("holds overdue bills under Unpaid too", () => {
    expect(BILLS.filter((b) => shows(b, "unpaid")).map((b) => b.number)).toEqual(["ASM-1", "RL-2"]);
    expect(BILLS.filter((b) => shows(b, "overdue")).map((b) => b.number)).toEqual(["RL-2"]);
    expect(BILLS.filter((b) => shows(b, "paid")).map((b) => b.number)).toEqual(["CPP-3"]);
  });
});

describe("BillsPage", () => {
  it("keeps the filter and the search when both change before the page redraws", async () => {
    serve();
    const router = renderApp("/bills");
    await screen.findByRole("link", { name: "ASM-1" });
    // One act: no render between the two changes, as on a busy machine.
    act(() => {
      fireEvent.click(within(filter()).getByRole("radio", { name: "Paid 1" }));
      fireEvent.change(screen.getByRole("searchbox", { name: "Search bills" }), {
        target: { value: "rent" },
      });
    });
    await waitFor(() => expect(router.state.location.search).toBe("?show=paid&q=rent"));
  });

  it("lists every bill with its supplier, category, amount and status", async () => {
    serve();
    renderApp("/bills");
    const row = (await screen.findByRole("link", { name: "RL-2" })).closest("tr")!;
    expect(within(row).getByText("Riverbank Logistics")).toBeInTheDocument();
    expect(within(row).getByText("Shipping")).toBeInTheDocument();
    expect(within(row).getByText("$1,250.50")).toBeInTheDocument();
    expect(within(row).getByText("Overdue")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "RL-2" })).toHaveClass("num");
    expect(row.querySelectorAll("td > span.num")).toHaveLength(2);
    expect(within(filter()).getByRole("radio", { name: "All 3" })).toBeChecked();
    expect(within(filter()).getByRole("radio", { name: "Unpaid 2" })).toBeInTheDocument();
  });

  it("filters by Paid, kept in the address, and finds a bill by its category", async () => {
    serve();
    const router = renderApp("/bills");
    await screen.findByRole("link", { name: "ASM-1" });
    await user.click(within(filter()).getByRole("radio", { name: "Paid 1" }));
    expect(await screen.findByRole("link", { name: "CPP-3" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "ASM-1" })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?show=paid");
    await user.click(within(filter()).getByRole("radio", { name: "All 3" }));
    await user.type(screen.getByRole("searchbox", { name: "Search bills" }), "rent");
    expect(await screen.findByRole("link", { name: "CPP-3" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "RL-2" })).not.toBeInTheDocument();
  });

  it("invites the first bill when there are none", async () => {
    serve({ "GET /bills": [] });
    renderApp("/bills");
    expect(await screen.findByText("No bills yet.")).toBeInTheDocument();
  });

  it("adds a bill through the form, dated today and due in 30 days", async () => {
    const requests = serve({ "POST /bills": bill(4, "EOS-9", "unpaid") });
    renderApp("/bills");
    await user.click(await screen.findByRole("button", { name: "New bill" }));
    const dialog = await screen.findByRole("dialog", { name: "New bill" });
    expect(within(dialog).getByLabelText(/Bill date/)).toHaveValue("2026-11-18");
    expect(within(dialog).getByLabelText(/Due date/)).toHaveValue("2026-12-18");
    await user.type(within(dialog).getByLabelText(/Bill number/), "EOS-9");
    await user.type(within(dialog).getByLabelText(/Supplier/), "Eastside Office Supply");
    await user.selectOptions(within(dialog).getByLabelText(/Category/), "Office supplies");
    await user.type(within(dialog).getByLabelText(/Amount/), "87.65");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === "POST")?.body).toEqual({
        number: "EOS-9",
        supplier: "Eastside Office Supply",
        category: "office_supplies",
        amount_cents: 8765,
        bill_date: "2026-11-18",
        due_date: "2026-12-18",
        notes: "",
      }),
    );
  });

  it("won't save a bill without its number, supplier, category or amount", async () => {
    const requests = serve();
    renderApp("/bills");
    await user.click(await screen.findByRole("button", { name: "New bill" }));
    const dialog = await screen.findByRole("dialog", { name: "New bill" });
    await user.clear(within(dialog).getByLabelText(/Due date/));
    await user.type(within(dialog).getByLabelText(/Due date/), "2026-11-01");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Enter the bill number")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter the supplier")).toBeInTheDocument();
    expect(within(dialog).getAllByText("Choose a category").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Enter an amount")).toBeInTheDocument();
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });

  it("shows the server's number check next to the number", async () => {
    const taken = "This supplier already has a bill with this number";
    serve({
      "GET /bills/1": BILLS[0],
      "PUT /bills/1": status(409, {
        error: { code: "conflict", message: taken, fields: { number: taken } },
      }),
    });
    renderApp("/bills");
    await rowAction("ASM-1", "Edit");
    const dialog = await screen.findByRole("dialog", { name: "Edit bill" });
    expect(within(dialog).getByLabelText(/Amount/)).toHaveValue("1250.50");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findAllByText(taken)).not.toHaveLength(0);
  });

  it("deletes a bill from its row, after asking", async () => {
    const requests = serve(losing("/bills", BILLS, 2));
    renderApp("/bills");
    await rowAction("RL-2", "Delete");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Delete bill RL-2?");
    await confirmDeleteByKeyboard();
    await vi.waitFor(() =>
      expect(requests.some((r) => r.method === "DELETE" && r.path === "/bills/2")).toBe(true),
    );
    await waitFor(() => expect(screen.getByRole("link", { name: "CPP-3" })).toHaveFocus());
  });
});

describe("BillPage", () => {
  it("shows the bill and marks it paid", async () => {
    let current = BILLS[0];
    const requests = serve({
      "GET /bills/1": () => current,
      "POST /bills/1/pay": () => (current = bill(1, "ASM-1", "paid")),
    });
    renderApp("/bills/1");
    expect(await screen.findByRole("heading", { level: 1, name: /ASM-1/ })).toBeInTheDocument();
    expect(screen.getByText("Raw materials")).toBeInTheDocument();
    expect(screen.getByText("Not paid yet")).toBeInTheDocument();
    expect(screen.getByText("No notes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark as paid" }));
    expect(await screen.findByText("Bill marked as paid")).toBeInTheDocument();
    expect(requests.some((r) => r.path === "/bills/1/pay")).toBe(true);
    expect(await screen.findByText("10 Nov 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark as unpaid" })).toBeInTheDocument();
  });

  it("marks a paid bill unpaid, and says when that's refused", async () => {
    serve({
      "GET /bills/3": BILLS[2],
      "POST /bills/3/unpay": status(409, {
        error: { code: "wrong_status", message: "This bill isn't paid yet.", fields: {} },
      }),
    });
    renderApp("/bills/3");
    await user.click(await screen.findByRole("button", { name: "Mark as unpaid" }));
    expect(await screen.findByText("This bill isn't paid yet.")).toBeInTheDocument();
  });

  it("opens the form from Edit, and deletes after asking", async () => {
    const requests = serve({ "GET /bills/2": { ...BILLS[1], notes: "Two pallets" } });
    const router = renderApp("/bills/2");
    expect(await screen.findByText("Two pallets")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit bill" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await confirmDeleteByKeyboard();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bills"));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Bills" })).toHaveFocus(),
    );
    expect(requests.some((r) => r.method === "DELETE" && r.path === "/bills/2")).toBe(true);
    await listShown();
    expect(askedAfterDelete(requests, "/bills/2")).toEqual([]);
  });

  it("says when it doesn't exist", async () => {
    serve();
    renderApp("/bills/99");
    expect(await screen.findByText("This bill doesn't exist.")).toBeInTheDocument();
  });
});
