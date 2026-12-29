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
  PRODUCTS,
  renderApp,
  rowAction,
  status,
  WARM_UP,
} from "../testing";
import { productToApi, readShow } from "./api";

// The first whole-app render in a file pays for loading every screen, outside the 1 s a test gets.
beforeAll(async () => {
  fakeServer();
  renderApp("/products");
  await screen.findByRole("link", { name: "Steel shelving" }, WARM_UP);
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

const filter = () => screen.getByRole("radiogroup", { name: "Show" });

describe("ProductsPage", () => {
  it("keeps the filter and the search when both change before the page redraws", async () => {
    fakeServer();
    const router = renderApp("/products");
    await screen.findByRole("link", { name: "Steel shelving" });
    // One act: no render between the two changes, as on a busy machine.
    act(() => {
      fireEvent.click(within(filter()).getByRole("radio", { name: "Archived 1" }));
      fireEvent.change(screen.getByRole("searchbox", { name: "Search products" }), {
        target: { value: "tube" },
      });
    });
    await waitFor(() => expect(router.state.location.search).toBe("?show=archived&q=tube"));
  });

  it("lists the active products with their prices, linked to each", async () => {
    fakeServer();
    renderApp("/products");
    expect(await screen.findByRole("link", { name: "Steel shelving" })).toHaveAttribute(
      "href",
      "/products/1",
    );
    expect(screen.getByText("$189.00")).toBeInTheDocument();
    expect(screen.getByText("$24.90")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Fluorescent tube" })).not.toBeInTheDocument();
    expect(within(filter()).getByRole("radio", { name: "Active 2" })).toBeChecked();
  });

  it("shows archived products under Archived, and every product under All", async () => {
    fakeServer();
    const router = renderApp("/products");
    await screen.findByRole("link", { name: "Steel shelving" });
    await user.click(within(filter()).getByRole("radio", { name: "Archived 1" }));
    expect(await screen.findByRole("link", { name: "Fluorescent tube" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Steel shelving" })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?show=archived");

    await user.click(within(filter()).getByRole("radio", { name: "All 3" }));
    expect(await screen.findByRole("link", { name: "Steel shelving" })).toBeInTheDocument();
    const tube = screen.getByRole("link", { name: "Fluorescent tube" }).closest("tr")!;
    expect(within(tube).getByText("Archived")).toBeInTheDocument();

    await user.click(within(filter()).getByRole("radio", { name: "Active 2" }));
    expect(router.state.location.search).toBe("");
  });

  it("opens on the filter in the address", async () => {
    fakeServer();
    renderApp("/products?show=all");
    expect(await screen.findByRole("link", { name: "Fluorescent tube" })).toBeInTheDocument();
    expect(within(filter()).getByRole("radio", { name: "All 3" })).toBeChecked();
  });

  it("finds a product by part of its description", async () => {
    fakeServer();
    renderApp("/products?q=five");
    expect(await screen.findByRole("link", { name: "Steel shelving" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Pallet wrap" })).not.toBeInTheDocument();
  });

  it("says when the filter leaves nothing, and clearing it shows every product", async () => {
    fakeServer({ "GET /products": [PRODUCTS[2]] });
    renderApp("/products");
    expect(await screen.findByText("No products match this filter.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(await screen.findByRole("link", { name: "Fluorescent tube" })).toBeInTheDocument();
  });

  it("invites the first product when there are none", async () => {
    fakeServer({ "GET /products": [] });
    renderApp("/products");
    expect(await screen.findByText("No products yet.")).toBeInTheDocument();
  });

  it("adds a product through the form, with its price in cents", async () => {
    const requests = fakeServer({ "POST /products": { id: 4 } });
    renderApp("/products");
    await user.click(await screen.findByRole("button", { name: "New product" }));
    const dialog = await screen.findByRole("dialog", { name: "New product" });
    expect(within(dialog).getByRole("checkbox", { name: "Archived" })).not.toBeChecked();
    await user.type(within(dialog).getByLabelText(/Name/), "Cable tray");
    await user.type(within(dialog).getByLabelText(/Unit price/), "1,250.50");
    await user.type(within(dialog).getByLabelText("Description"), "Galvanised");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === "POST")?.body).toEqual({
        name: "Cable tray",
        description: "Galvanised",
        unit_price_cents: 125050,
        archived: false,
      }),
    );
  });

  it("won't save a product without a price, and says so next to the field", async () => {
    const requests = fakeServer();
    renderApp("/products");
    await user.click(await screen.findByRole("button", { name: "New product" }));
    const dialog = await screen.findByRole("dialog", { name: "New product" });
    await user.type(within(dialog).getByLabelText(/Name/), "Cable tray");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Enter a unit price")).toBeInTheDocument();
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });

  it("shows the server's name check next to the name", async () => {
    fakeServer({
      "POST /products": status(409, {
        error: {
          code: "conflict",
          message: "A product with this name already exists",
          fields: { name: "A product with this name already exists" },
        },
      }),
    });
    renderApp("/products");
    await user.click(await screen.findByRole("button", { name: "New product" }));
    const dialog = await screen.findByRole("dialog", { name: "New product" });
    await user.type(within(dialog).getByLabelText(/Name/), "Steel shelving");
    await user.type(within(dialog).getByLabelText(/Unit price/), "5");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findAllByText("A product with this name already exists"),
    ).not.toHaveLength(0);
  });

  it("archives a product from its row's Edit", async () => {
    const requests = fakeServer({ "PUT /products/1": { id: 1 } });
    renderApp("/products");
    await rowAction("Steel shelving", "Edit");
    const dialog = await screen.findByRole("dialog", { name: "Edit product" });
    expect(within(dialog).getByLabelText(/Unit price/)).toHaveValue("189");
    await user.click(within(dialog).getByRole("checkbox", { name: "Archived" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === "PUT")?.body).toEqual({
        name: "Steel shelving",
        description: "Five shelves",
        unit_price_cents: 18900,
        archived: true,
      }),
    );
  });

  it("tells the user when the product to edit can't be read", async () => {
    fakeServer();
    renderApp("/products");
    await rowAction("Pallet wrap", "Edit");
    expect(await screen.findByText("Not found")).toBeInTheDocument();
  });

  it("deletes a product from its row, after asking", async () => {
    const requests = fakeServer(losing("/products", PRODUCTS, 2));
    renderApp("/products");
    await rowAction("Pallet wrap", "Delete");
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Delete Pallet wrap?");
    expect(dialog).toHaveTextContent("This can't be undone.");
    await confirmDeleteByKeyboard();
    await vi.waitFor(() =>
      expect(requests.some((r) => r.method === "DELETE" && r.path === "/products/2")).toBe(true),
    );
    await waitFor(() => expect(screen.getByRole("link", { name: "Steel shelving" })).toHaveFocus());
  });

  it("shows the load error when the list can't be read", async () => {
    fakeServer({
      "GET /products": status(500, { error: { code: "x", message: "x", fields: {} } }),
    });
    renderApp("/products");
    expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
  });
});

describe("ProductPage", () => {
  it("shows the product's price, status, description and who added it", async () => {
    fakeServer();
    renderApp("/products/1");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Steel shelving" }),
    ).toBeInTheDocument();
    expect(screen.getByText("$189.00")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Five shelves")).toBeInTheDocument();
    expect(screen.getByText("Added by Ayşe Demir on 10 Nov 2026")).toBeInTheDocument();
    const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(within(header).getByRole("link", { name: "Products" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("marks an archived product and says when there's no description", async () => {
    fakeServer({
      "GET /products/3": {
        ...PRODUCTS[2],
        description: null,
        created_at: "2026-10-01T09:00:00",
        created_by_name: null,
      },
    });
    renderApp("/products/3");
    await screen.findByRole("heading", { level: 1, name: "Fluorescent tube" });
    expect(screen.getAllByText("Archived")).toHaveLength(2);
    expect(screen.getByText("No description")).toBeInTheDocument();
    expect(screen.getByText("Added with the sample data on 1 Oct 2026")).toBeInTheDocument();
  });

  it("edits the product from its page", async () => {
    const requests = fakeServer({ "PUT /products/1": { id: 1 } });
    renderApp("/products/1");
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit product" });
    const priceField = within(dialog).getByLabelText(/Unit price/);
    await user.clear(priceField);
    await user.type(priceField, "199.99");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === "PUT")?.body).toMatchObject({
        unit_price_cents: 19999,
      }),
    );
  });

  it("deletes the product and goes back to the list", async () => {
    const requests = fakeServer();
    const router = renderApp("/products/1");
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await confirmDeleteByKeyboard();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/products"));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Products" })).toHaveFocus(),
    );
    expect(requests.some((r) => r.method === "DELETE" && r.path === "/products/1")).toBe(true);
    await listShown();
    expect(askedAfterDelete(requests, "/products/1")).toEqual([]);
  });

  it("says when the product doesn't exist", async () => {
    fakeServer();
    renderApp("/products/99");
    expect(await screen.findByText("This product doesn't exist.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to products" })).toHaveAttribute(
      "href",
      "/products",
    );
  });
});

describe("products api", () => {
  it("reads the filter from the address, Active unless it says otherwise", () => {
    expect(readShow(null)).toBe("active");
    expect(readShow("archived")).toBe("archived");
    expect(readShow("all")).toBe("all");
    expect(readShow("nonsense")).toBe("active");
  });

  it("sends the price as cents, without floating-point drift", () => {
    expect(
      productToApi({ name: "A", description: "", unit_price: "$0.29", archived: false })
        .unit_price_cents,
    ).toBe(29);
  });
});
