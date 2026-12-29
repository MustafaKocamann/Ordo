import { cleanup, screen, waitFor, within } from "@testing-library/react";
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
import {
  BILLING_REPLIES,
  invoiceWithLines,
  quote,
  QUOTES,
  quoteWithLines,
  stubObjectUrls,
} from "../testing";

const pdf = vi.hoisted(() => ({
  pdfBlob: vi.fn(async () => new Blob(["%PDF-1.7"], { type: "application/pdf" })),
}));
vi.mock("../pdf/render", () => pdf);

// The first whole-app render in a file pays for loading every screen, outside the 1 s a test gets.
beforeAll(async () => {
  fakeServer(BILLING_REPLIES);
  renderApp("/quotes");
  await screen.findByRole("link", { name: "Q-0001" }, WARM_UP);
  cleanup();
  stopAuth();
  localStorage.clear();
  vi.unstubAllGlobals();
});

let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  user = userEvent.setup({ delay: null });
  stubObjectUrls();
  pdf.pdfBlob.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

const serve = (replies: Record<string, unknown> = {}) =>
  fakeServer({ ...BILLING_REPLIES, ...replies });
const filter = () => screen.getByRole("radiogroup", { name: "Show" });
const header = () => screen.getByRole("heading", { level: 1 }).closest("header")!;
const button = (name: string) => within(header()).getByRole("button", { name });

describe("QuotesPage", () => {
  it("sorts by the number's value, so Q-10000 comes before Q-9999, newest first", async () => {
    serve({
      "GET /quotes": [
        { ...quote(1, "draft"), number: 9999 },
        { ...quote(2, "draft"), number: 10000 },
      ],
    });
    renderApp("/quotes");
    const links = await screen.findAllByRole("link", { name: /^Q-/ });
    expect(links.map((l) => l.textContent)).toEqual(["Q-10000", "Q-9999"]);
  });

  it("lists every quote, newest first, with its organization, total and status", async () => {
    serve();
    renderApp("/quotes");
    const links = await screen.findAllByRole("link", { name: /^Q-/ });
    expect(links.map((l) => l.textContent)).toEqual([
      "Q-0005",
      "Q-0004",
      "Q-0003",
      "Q-0002",
      "Q-0001",
    ]);
    expect(links[4]).toHaveAttribute("href", "/quotes/1");
    const expired = screen.getByRole("link", { name: "Q-0003" }).closest("tr")!;
    expect(within(expired).getByText("Beta Foods")).toBeInTheDocument();
    expect(within(expired).getByText("Expired")).toBeInTheDocument();
    expect(within(expired).getByText("$378.00")).toBeInTheDocument();
    // The number and both dates in JetBrains Mono, as IDs and dates in every table.
    expect(links[2]).toHaveClass("num");
    expect(expired.querySelectorAll("td > span.num")).toHaveLength(2);
    expect(within(filter()).getByRole("radio", { name: "All 5" })).toBeChecked();
  });

  it("filters by status, kept in the address", async () => {
    serve();
    const router = renderApp("/quotes");
    await screen.findByRole("link", { name: "Q-0001" });
    await user.click(within(filter()).getByRole("radio", { name: "Expired 1" }));
    expect(await screen.findByRole("link", { name: "Q-0003" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Q-0001" })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?show=expired");
    await user.click(within(filter()).getByRole("radio", { name: "All 5" }));
    expect(router.state.location.search).toBe("");
  });

  it("says when a filter leaves nothing, and clears it", async () => {
    serve({ "GET /quotes": [quoteWithLines(1, "draft")] });
    renderApp("/quotes?show=declined");
    expect(await screen.findByText("No quotes match this filter.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(await screen.findByRole("link", { name: "Q-0001" })).toBeInTheDocument();
  });

  it("invites the first quote when there are none", async () => {
    serve({ "GET /quotes": [] });
    renderApp("/quotes");
    expect(await screen.findByText("No quotes yet.")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "New quote" })[0]).toHaveAttribute(
      "href",
      "/quotes/new",
    );
  });

  it("opens a quote's page from its row's Edit", async () => {
    serve({ "GET /quotes/2": quoteWithLines(2, "sent") });
    const router = renderApp("/quotes");
    await rowAction("Q-0002", "Edit");
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/quotes/2"));
  });

  it("deletes a quote from its row, after asking", async () => {
    const requests = serve(losing("/quotes", QUOTES, 5));
    renderApp("/quotes");
    await rowAction("Q-0005", "Delete");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Delete Q-0005?");
    await confirmDeleteByKeyboard();
    await vi.waitFor(() =>
      expect(requests.some((r) => r.method === "DELETE" && r.path === "/quotes/5")).toBe(true),
    );
    await waitFor(() => expect(screen.getByRole("link", { name: "Q-0004" })).toHaveFocus());
  });
});

describe("A new quote", () => {
  it("starts today, valid for 30 days, with one line, and a preview of the PDF", async () => {
    serve();
    renderApp("/quotes/new");
    expect(await screen.findByRole("heading", { level: 1, name: "New quote" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Date/)).toHaveValue("2026-11-18");
    expect(screen.getByLabelText(/Valid until/)).toHaveValue("2026-12-18");
    expect(screen.getAllByRole("group", { name: /^Line \d/ })).toHaveLength(1);
    const preview = await screen.findByTitle("PDF preview");
    expect(preview.getAttribute("src")).toMatch(/^blob:pdf-/);
    expect(pdf.pdfBlob).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Quote", number: null, total: "$0.00" }),
    );
    expect(within(header()).queryByRole("button", { name: "Mark as sent" })).toBeNull();
  });

  it("is saved from a product and a typed line, in cents, and then opens", async () => {
    const requests = serve({ "POST /quotes": quoteWithLines(9, "draft") });
    const router = renderApp("/quotes/new");
    await user.click(await screen.findByLabelText(/Organization/));
    await user.click(await screen.findByRole("option", { name: "Alpha Supply" }));
    await user.click(screen.getByLabelText(/^Contact/));
    await user.click(await screen.findByRole("option", { name: /Ann Alpha/ }));

    await user.click(screen.getByLabelText("Product"));
    await user.click(await screen.findByRole("option", { name: /Steel shelving/ }));
    expect(screen.getByLabelText(/Description/)).toHaveValue("Steel shelving");
    expect(screen.getByLabelText(/Unit price/)).toHaveValue("189");
    await user.clear(screen.getByLabelText(/Qty/));
    await user.type(screen.getByLabelText(/Qty/), "3");

    await user.click(screen.getByRole("button", { name: "Add line" }));
    const second = screen.getAllByRole("group", { name: /^Line \d/ })[1];
    await user.type(within(second).getByLabelText(/Description/), "Delivery");
    await user.type(within(second).getByLabelText(/Unit price/), "45.50");
    expect(await screen.findByText("$612.50")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Notes"), "Price held for 30 days");
    await user.click(button("Save quote"));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/quotes/9"));
    expect(requests.find((r) => r.method === "POST")?.body).toEqual({
      organization_id: 1,
      contact_id: 11,
      issue_date: "2026-11-18",
      expiry_date: "2026-12-18",
      notes: "Price held for 30 days",
      lines: [
        { product_id: 1, description: "Steel shelving", quantity: 3, unit_price_cents: 18900 },
        { product_id: null, description: "Delivery", quantity: 1, unit_price_cents: 4550 },
      ],
    });
    expect(await screen.findByText("Quote saved")).toBeInTheDocument();
  });

  it("won't save without an organization or a description, and says so next to each", async () => {
    const requests = serve();
    renderApp("/quotes/new");
    await user.click(await screen.findByRole("button", { name: "Save quote" }));
    expect(await screen.findByText("Choose an organization")).toBeInTheDocument();
    expect(screen.getByText("Enter a description")).toBeInTheDocument();
    expect(screen.getByText("Enter a unit price")).toBeInTheDocument();
    expect(screen.getByText("2 fields need fixing.")).toBeInTheDocument();
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });

  it("removes a line, but never the last one", async () => {
    serve();
    renderApp("/quotes/new");
    await user.click(await screen.findByRole("button", { name: "Add line" }));
    expect(screen.getAllByRole("group", { name: /^Line \d/ })).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Remove line 2" }));
    expect(screen.getAllByRole("group", { name: /^Line \d/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Remove line 1" })).toBeDisabled();
    // Focus moves to the line left in its place, not to the page.
    await vi.waitFor(() => expect(screen.getByLabelText(/Description/)).toHaveFocus());
  });

  it("asks before leaving with unsaved changes", async () => {
    serve();
    const router = renderApp("/quotes/new");
    await user.type(await screen.findByLabelText("Notes"), "Half typed");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Products" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Discard changes?" });
    await user.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(router.state.location.pathname).toBe("/quotes/new");
    expect(screen.getByLabelText("Notes")).toHaveValue("Half typed");
    await user.click(screen.getByRole("link", { name: "Products" }));
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/products"));
  });
});

describe("A draft quote", () => {
  it("shows its number, status, lines and who added it", async () => {
    serve({ "GET /quotes/1": quoteWithLines(1, "draft") });
    renderApp("/quotes/1");
    expect(await screen.findByRole("heading", { level: 1, name: /Q-0001/ })).toBeInTheDocument();
    expect(within(header()).getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("Added by Ayşe Demir on 1 Nov 2026")).toBeInTheDocument();
    expect(screen.getByLabelText(/Description/)).toHaveValue("Steel shelving");
    expect(screen.getAllByText("$378.00").length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/Description/)).toBeEnabled();
  });

  it("is saved again with its changes", async () => {
    const requests = serve({
      "GET /quotes/1": quoteWithLines(1, "draft"),
      "PUT /quotes/1": quoteWithLines(1, "draft", { notes: "Updated" }),
    });
    renderApp("/quotes/1");
    await user.type(await screen.findByLabelText("Notes"), "Updated");
    await user.click(button("Save quote"));
    expect(await screen.findByText("Quote saved")).toBeInTheDocument();
    expect(requests.find((r) => r.method === "PUT")?.body).toMatchObject({ notes: "Updated" });
  });

  it("puts the server's field messages next to their fields", async () => {
    serve({
      "GET /quotes/1": quoteWithLines(1, "draft"),
      "PUT /quotes/1": status(422, {
        error: {
          code: "validation_error",
          message: "Check the highlighted fields.",
          fields: { expiry_date: "Choose a date on or after the quote's date" },
        },
      }),
    });
    renderApp("/quotes/1");
    await user.type(await screen.findByLabelText("Notes"), "x");
    await user.click(button("Save quote"));
    expect(
      await screen.findByText("Choose a date on or after the quote's date"),
    ).toBeInTheDocument();
  });

  it("is saved first when marked as sent with unsaved changes", async () => {
    let current = quoteWithLines(1, "draft");
    const requests = serve({
      "GET /quotes/1": () => current,
      "PUT /quotes/1": () => current,
      "POST /quotes/1/send": () => (current = quoteWithLines(1, "sent")),
    });
    renderApp("/quotes/1");
    await user.type(await screen.findByLabelText("Notes"), "Sent by email");
    await user.click(button("Mark as sent"));
    expect(await screen.findByText("Quote marked as sent")).toBeInTheDocument();
    const saves = requests.filter((r) => r.method !== "GET").map((r) => `${r.method} ${r.path}`);
    expect(saves).toEqual(["PUT /quotes/1", "POST /quotes/1/send"]);
    expect(await within(header()).findByText("Sent")).toBeInTheDocument();
    // Mark as sent is gone with the draft status: focus is on the heading, not lost.
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("is declined", async () => {
    const requests = serve({
      "GET /quotes/1": quoteWithLines(1, "draft"),
      "POST /quotes/1/decline": quoteWithLines(1, "declined"),
    });
    renderApp("/quotes/1");
    await user.click(await screen.findByRole("button", { name: "Decline" }));
    expect(await screen.findByText("Quote declined")).toBeInTheDocument();
    expect(requests.filter((r) => r.method === "PUT")).toHaveLength(0);
  });

  it("downloads its PDF, named after its number", async () => {
    serve({ "GET /quotes/1": quoteWithLines(1, "draft") });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderApp("/quotes/1");
    await user.click(await screen.findByRole("button", { name: "Download PDF" }));
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe("Q-0001.pdf");
    expect(pdf.pdfBlob).toHaveBeenLastCalledWith(
      expect.objectContaining({ number: "Q-0001", organization: "Alpha Supply", total: "$378.00" }),
    );
    click.mockRestore();
  });

  it("says when the PDF can't be made", async () => {
    serve({ "GET /quotes/1": quoteWithLines(1, "draft") });
    pdf.pdfBlob.mockRejectedValue(new Error("no font"));
    renderApp("/quotes/1");
    await user.click(await screen.findByRole("button", { name: "Download PDF" }));
    expect(await screen.findByText("Couldn't make the PDF. Try again.")).toBeInTheDocument();
    expect(await screen.findByText("The preview couldn't be drawn.")).toBeInTheDocument();
    pdf.pdfBlob.mockReset();
    pdf.pdfBlob.mockImplementation(async () => new Blob(["%PDF"]));
  });

  it("is deleted from its page, after asking", async () => {
    const requests = serve({ "GET /quotes/1": quoteWithLines(1, "draft") });
    const router = renderApp("/quotes/1");
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await confirmDeleteByKeyboard();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/quotes"));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Quotes" })).toHaveFocus(),
    );
    expect(requests.some((r) => r.method === "DELETE" && r.path === "/quotes/1")).toBe(true);
    await listShown();
    expect(askedAfterDelete(requests, "/quotes/1")).toEqual([]);
  });

  it("with unsaved changes, is deleted without asking to discard them", async () => {
    // Codex's finding 1 (29 Dec 2026): the delete goes through `open`, which lets LeaveGuard pass.
    serve({ "GET /quotes/1": quoteWithLines(1, "draft") });
    const router = renderApp("/quotes/1");
    await user.type(await screen.findByLabelText("Notes"), "Half typed");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await confirmDeleteByKeyboard();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/quotes"));
    await listShown();
    expect(screen.queryByRole("alertdialog", { name: "Discard changes?" })).toBeNull();
  });
});

describe("A quote that isn't a draft", () => {
  it("is read-only, and can be accepted", async () => {
    let current = quoteWithLines(2, "sent");
    serve({
      "GET /quotes/2": () => current,
      "POST /quotes/2/accept": () => (current = quoteWithLines(2, "accepted")),
    });
    renderApp("/quotes/2");
    expect(
      await screen.findByText("Only drafts can be changed. Copy to a new draft to make changes."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Description/)).toBeDisabled();
    expect(within(header()).queryByRole("button", { name: "Save quote" })).toBeNull();
    await user.click(button("Mark as accepted"));
    expect(await screen.findByText("Quote marked as accepted")).toBeInTheDocument();
    expect(await within(header()).findByRole("button", { name: "Create invoice" })).toBeVisible();
  });

  it("is copied to a new draft, which opens", async () => {
    serve({
      "GET /quotes/3": quoteWithLines(3, "expired"),
      "POST /quotes/3/copy": quoteWithLines(6, "draft"),
    });
    const router = renderApp("/quotes/3");
    await user.click(await screen.findByRole("button", { name: "Copy to new draft" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/quotes/6"));
    expect(await screen.findByText("Copied to a new draft")).toBeInTheDocument();
  });

  it("when accepted, becomes an invoice, which opens", async () => {
    serve({
      "GET /quotes/4": quoteWithLines(4, "accepted"),
      "POST /quotes/4/invoice": { id: 7, number: 7, due_date: "2026-12-18" },
    });
    const router = renderApp("/quotes/4");
    await user.click(await screen.findByRole("button", { name: "Create invoice" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/invoices/7"));
  });

  it("opens the invoice made from it instead of creating another", async () => {
    const requests = serve({
      "GET /quotes/4": quoteWithLines(4, "accepted", { invoice_id: 3, invoice_number: 3 }),
      "GET /invoices/3": invoiceWithLines(3, "draft", { quote_id: 4, quote_number: 4 }),
    });
    const router = renderApp("/quotes/4");
    expect(await screen.findByRole("link", { name: "Invoiced as INV-0003" })).toHaveAttribute(
      "href",
      "/invoices/3",
    );
    await user.click(await within(header()).findByRole("button", { name: "Open invoice" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/invoices/3"));
    expect(requests.some((r) => r.method === "POST" && r.path === "/quotes/4/invoice")).toBe(false);
  });

  it("shows the server's refusal", async () => {
    serve({
      "GET /quotes/5": quoteWithLines(5, "sent"),
      "POST /quotes/5/accept": status(409, {
        error: {
          code: "wrong_status",
          message: "Only a sent quote can be marked as accepted.",
          fields: {},
        },
      }),
    });
    renderApp("/quotes/5");
    await user.click(await screen.findByRole("button", { name: "Mark as accepted" }));
    expect(
      await screen.findByText("Only a sent quote can be marked as accepted."),
    ).toBeInTheDocument();
  });

  it("says when it doesn't exist", async () => {
    serve();
    renderApp("/quotes/99");
    expect(await screen.findByText("This quote doesn't exist.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to quotes" })).toHaveAttribute("href", "/quotes");
  });
});
