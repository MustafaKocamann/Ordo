import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Users } from "lucide-react";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { applyLanguage } from "../i18n";
import { DataTable, type TableColumn } from "./DataTable";

type Row = { id: number; name: string; city: string; value: number };
const rows: Row[] = [
  { id: 1, name: "Northgate Supply", city: "Leeds", value: 300 },
  { id: 2, name: "Alder & Finch", city: "York", value: 100 },
  { id: 3, name: "Corbel Packaging", city: "Leeds", value: 200 },
];
const columns: TableColumn<Row>[] = [
  { id: "name", accessorKey: "name", header: "Name" },
  { id: "city", accessorKey: "city", header: "City" },
  {
    id: "value",
    accessorKey: "value",
    header: "Value",
    enableGlobalFilter: false,
    meta: { numeric: true },
  },
];

function Where() {
  const loc = useLocation();
  return <output data-testid="url">{loc.search}</output>;
}

function setup(url = "/", data = rows) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <DataTable
        rows={data}
        columns={columns}
        noun="organizations"
        icon={Users}
        hrefFor={(r) => `/o/${r.id}`}
        defaultSort={{ id: "name" }}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        newAction={<button type="button">New organization</button>}
      />
      <Where />
    </MemoryRouter>,
  );
  return userEvent.setup({ delay: null });
}

const names = () =>
  within(screen.getAllByRole("rowgroup")[1])
    .getAllByRole("link")
    .map((a) => a.textContent);

describe("DataTable", () => {
  it("sorts by the default column", () => {
    setup();
    expect(names()).toEqual(["Alder & Finch", "Corbel Packaging", "Northgate Supply"]);
    expect(screen.getByRole("columnheader", { name: /Name/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
  });

  it("puts the cursor in the search box when / is pressed (salesperson idea 4)", async () => {
    const user = setup();
    await user.keyboard("/");
    expect(screen.getByRole("searchbox")).toHaveFocus();
    expect(screen.getByRole("searchbox")).toHaveValue("");
    await user.keyboard("a/b");
    expect(screen.getByRole("searchbox")).toHaveValue("a/b");
  });

  it("searches across text columns as you type", async () => {
    const user = setup();
    await user.type(screen.getByRole("searchbox", { name: "Search organizations" }), "leeds");
    expect(names()).toEqual(["Corbel Packaging", "Northgate Supply"]);
    expect(screen.getByTestId("url")).toHaveTextContent("q=leeds");
  });

  it("sorts on a heading click and reverses on a second click, with aria-sort", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Value" }));
    expect(names()).toEqual(["Alder & Finch", "Corbel Packaging", "Northgate Supply"]);
    expect(screen.getByRole("columnheader", { name: /Value/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(screen.getByRole("columnheader", { name: /Name/ })).not.toHaveAttribute("aria-sort");
    await user.click(screen.getByRole("button", { name: "Value" }));
    expect(names()).toEqual(["Northgate Supply", "Corbel Packaging", "Alder & Finch"]);
    expect(screen.getByRole("columnheader", { name: /Value/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    expect(screen.getByTestId("url")).toHaveTextContent("sort=value&dir=desc");
  });

  it("two clicks before the page redraws still sort descending", () => {
    setup();
    const value = screen.getByRole("button", { name: "Value" });
    // One act around both clicks: React draws once, after the second click.
    act(() => {
      fireEvent.click(value);
      fireEvent.click(value);
    });
    expect(screen.getByRole("columnheader", { name: /Value/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    expect(screen.getByTestId("url")).toHaveTextContent("sort=value&dir=desc");
  });

  it("search finds Turkish capitals with plain letters", async () => {
    const user = setup("/", [
      ...rows,
      { id: 4, name: "İstanbul Lojistik", city: "IŞIK", value: 50 },
    ]);
    // Pasting puts each word in at once: what's under test is the match, not the typing.
    await user.click(screen.getByRole("searchbox"));
    await user.paste("istanbul");
    expect(names()).toEqual(["İstanbul Lojistik"]);
    await user.clear(screen.getByRole("searchbox"));
    await user.paste("işik");
    expect(names()).toEqual(["İstanbul Lojistik"]);
    await user.clear(screen.getByRole("searchbox"));
    await user.paste("ISIK");
    expect(names()).toEqual(["İstanbul Lojistik"]);
  });

  it("sorts Turkish names in alphabet order", () => {
    setup(
      "/",
      ["Zeta", "Çelik", "Avcı", "Öztürk"].map((name, i) => ({
        id: i + 1,
        name,
        city: "",
        value: i,
      })),
    );
    expect(names()).toEqual(["Avcı", "Çelik", "Öztürk", "Zeta"]);
  });

  it("in Turkish, sorts by the Turkish alphabet (Ş after S)", () => {
    applyLanguage("tr");
    try {
      setup(
        "/",
        ["Şahin", "Sözen", "Sarp"].map((name, i) => ({ id: i + 1, name, city: "", value: i })),
      );
      expect(names()).toEqual(["Sarp", "Sözen", "Şahin"]);
    } finally {
      applyLanguage("en");
    }
  });

  it("restores search and sort from the URL", () => {
    setup("/?q=leeds&sort=name&dir=desc");
    expect(screen.getByRole("searchbox")).toHaveValue("leeds");
    expect(names()).toEqual(["Northgate Supply", "Corbel Packaging"]);
  });

  it("says when nothing matches and clears the search", async () => {
    const user = setup("/?q=smith");
    expect(screen.getByText('No organizations match "smith".')).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(names()).toHaveLength(3);
  });

  it("shows the empty state with its action when there are no records", () => {
    setup("/", []);
    expect(screen.getByText("No organizations yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New organization" })).toBeInTheDocument();
  });
});

describe("DataTable after a delete", () => {
  /** Picks Delete on `name`'s row, and gives the focus function ConfirmDelete would get, and a
   * way to draw the table again without that row. */
  async function deleteRow(name: string, data = rows) {
    const onDelete = vi.fn();
    const table = (shown: Row[]) => (
      <MemoryRouter>
        <DataTable
          rows={shown}
          columns={columns}
          noun="organizations"
          icon={Users}
          hrefFor={(r) => `/o/${r.id}`}
          defaultSort={{ id: "name" }}
          onEdit={vi.fn()}
          onDelete={onDelete}
          newAction={<button type="button">New organization</button>}
        />
      </MemoryRouter>
    );
    const { rerender } = render(table(data));
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole("button", { name: `Actions for ${name}` }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalled());
    const [row, focusAfter] = onDelete.mock.calls[0] as [Row, () => HTMLElement | null];
    expect(row.name).toBe(name);
    return {
      focusAfter,
      // The table resets its own state a moment after new rows, so wait for that inside act().
      redraw: () => act(async () => rerender(table(data.filter((r) => r.name !== name)))),
    };
  }

  it.each([
    { action: "Edit", keys: [] as string[] },
    { action: "Delete", keys: ["{ArrowDown}"] },
  ])(
    "asks for $action once the menu has given focus back to the row's actions",
    async ({ action, keys }) => {
      let focusedThen: Element | null = null;
      const note = () => (focusedThen = document.activeElement);
      render(
        <MemoryRouter>
          <DataTable
            rows={rows}
            columns={columns}
            noun="organizations"
            icon={Users}
            hrefFor={(r) => `/o/${r.id}`}
            defaultSort={{ id: "name" }}
            onEdit={note}
            onDelete={note}
            newAction={<button type="button">New organization</button>}
          />
        </MemoryRouter>,
      );
      const user = userEvent.setup({ delay: null });
      const actions = screen.getByRole("button", { name: "Actions for Corbel Packaging" });
      actions.focus();
      await user.keyboard("{Enter}");
      expect(await screen.findByRole("menuitem", { name: "Edit" })).toHaveFocus();
      for (const key of keys) await user.keyboard(key);
      expect(screen.getByRole("menuitem", { name: action })).toHaveFocus();
      await user.keyboard("{Enter}");
      // The dialog takes whatever has focus as the button that opened it, for Cancel and Esc.
      await waitFor(() => expect(focusedThen).toBe(actions));
    },
  );

  it("waits while the deleted row is still drawn, then gives the row now in its place", async () => {
    const { focusAfter, redraw } = await deleteRow("Corbel Packaging");
    expect(focusAfter()).toBeNull();
    await redraw();
    expect(focusAfter()).toBe(screen.getByRole("link", { name: "Northgate Supply" }));
  });

  it("gives the row before when the last row went", async () => {
    const { focusAfter, redraw } = await deleteRow("Northgate Supply");
    await redraw();
    expect(focusAfter()).toBe(screen.getByRole("link", { name: "Corbel Packaging" }));
  });

  it("gives the search box when no row is left", async () => {
    const { focusAfter, redraw } = await deleteRow("Leeds Only", [
      { id: 9, name: "Leeds Only", city: "Leeds", value: 1 },
    ]);
    await redraw();
    expect(screen.getByText("No organizations yet.")).toBeInTheDocument();
    expect(focusAfter()).toBe(screen.getByRole("searchbox"));
  });
});
