import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../../auth";
import { applyLanguage } from "../../i18n";
import { fakeServer, renderApp, WARM_UP } from "../../crm/testing";
import { BILLING_REPLIES, invoiceWithLines, stubObjectUrls } from "../testing";

vi.mock("../pdf/render", () => ({ pdfBlob: vi.fn(async () => new Blob(["%PDF-1.7"])) }));

beforeAll(async () => {
  fakeServer(BILLING_REPLIES);
  renderApp("/invoices");
  await screen.findByRole("link", { name: "INV-0001" }, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  user = userEvent.setup({ delay: null });
  stubObjectUrls();
});
afterEach(() => {
  vi.unstubAllGlobals();
  applyLanguage("en");
});

const serve = (replies: Record<string, unknown> = {}) =>
  fakeServer({ ...BILLING_REPLIES, ...replies });
const filter = () => screen.getByRole("radiogroup", { name: "Show" });
const header = () => screen.getByRole("heading", { level: 1 }).closest("header")!;

describe("InvoicesPage", () => {
  it("keeps the filter and the search when both change before the page redraws", async () => {
    serve();
    const router = renderApp("/invoices");
    await screen.findByRole("link", { name: "INV-0001" });
    // One act: no render between the two changes, as on a busy machine.
    act(() => {
      fireEvent.click(within(filter()).getByRole("radio", { name: "Unpaid 2" }));
      fireEvent.change(screen.getByRole("searchbox", { name: "Search invoices" }), {
        target: { value: "0001" },
      });
    });
    await waitFor(() => expect(router.state.location.search).toBe("?show=unpaid&q=0001"));
  });

  it("counts unpaid invoices with the overdue ones, and shows each under its filter", async () => {
    serve();
    const router = renderApp("/invoices");
    await screen.findByRole("link", { name: "INV-0001" });
    expect(within(filter()).getByRole("radio", { name: "All 4" })).toBeChecked();
    await user.click(within(filter()).getByRole("radio", { name: "Unpaid 2" }));
    expect(await screen.findByRole("link", { name: "INV-0003" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "INV-0002" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "INV-0004" })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?show=unpaid");
    await user.click(within(filter()).getByRole("radio", { name: "Overdue 1" }));
    expect(screen.queryByRole("link", { name: "INV-0002" })).not.toBeInTheDocument();
    const row = screen.getByRole("link", { name: "INV-0003" }).closest("tr")!;
    expect(within(row).getByText("Overdue")).toBeInTheDocument();
  });

  it("in Turkish, calls one overdue invoice Gecikti and the filter Gecikenler", async () => {
    applyLanguage("tr");
    serve();
    renderApp("/invoices");
    const row = (await screen.findByRole("link", { name: "INV-0003" })).closest("tr")!;
    expect(within(row).getByText("Gecikti")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Gecikenler 1" })).toBeInTheDocument();
  });

  it("has New invoice, which opens an empty invoice due in 30 days", async () => {
    serve();
    renderApp("/invoices");
    await user.click((await screen.findAllByRole("link", { name: "New invoice" }))[0]);
    expect(
      await screen.findByRole("heading", { level: 1, name: "New invoice" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Due date/)).toHaveValue("2026-12-18");
    expect(within(header()).getByRole("button", { name: "Save invoice" })).toBeInTheDocument();
  });
});

describe("InvoicePage", () => {
  it("marks a sent invoice as paid", async () => {
    let current = invoiceWithLines(2, "sent");
    const requests = serve({
      "GET /invoices/2": () => current,
      "POST /invoices/2/pay": () => (current = invoiceWithLines(2, "paid")),
    });
    renderApp("/invoices/2");
    await user.click(await screen.findByRole("button", { name: "Mark as paid" }));
    expect(await screen.findByText("Invoice marked as paid")).toBeInTheDocument();
    expect(requests.some((r) => r.method === "POST" && r.path === "/invoices/2/pay")).toBe(true);
    expect(await within(header()).findByRole("button", { name: "Mark as unpaid" })).toBeVisible();
  });

  it("marks a paid invoice as unpaid", async () => {
    const requests = serve({
      "GET /invoices/4": invoiceWithLines(4, "paid"),
      "POST /invoices/4/unpay": invoiceWithLines(4, "sent"),
    });
    renderApp("/invoices/4");
    await user.click(await screen.findByRole("button", { name: "Mark as unpaid" }));
    expect(await screen.findByText("Invoice marked as unpaid")).toBeInTheDocument();
    expect(requests.some((r) => r.path === "/invoices/4/unpay")).toBe(true);
  });

  it("sends a draft, and links to the quote it came from", async () => {
    const requests = serve({
      "GET /invoices/1": invoiceWithLines(1, "draft", { quote_id: 4, quote_number: 4 }),
      "POST /invoices/1/send": invoiceWithLines(1, "sent"),
    });
    renderApp("/invoices/1");
    expect(await screen.findByRole("link", { name: "From Q-0004" })).toHaveAttribute(
      "href",
      "/quotes/4",
    );
    expect(screen.getByLabelText(/Due date/)).toHaveValue("2026-12-01");
    await user.click(within(header()).getByRole("button", { name: "Mark as sent" }));
    expect(await screen.findByText("Invoice marked as sent")).toBeInTheDocument();
    expect(requests.some((r) => r.path === "/invoices/1/send")).toBe(true);
  });

  it("says when it doesn't exist", async () => {
    serve();
    renderApp("/invoices/99");
    expect(await screen.findByText("This invoice doesn't exist.")).toBeInTheDocument();
  });
});
