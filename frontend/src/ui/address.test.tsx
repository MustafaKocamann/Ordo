import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router";
import { describe, expect, it } from "vitest";
import { useAddressParams } from "./address";

/** A page's filter: it writes `show`, as a page does above its table. */
function Filter() {
  const [params, change] = useAddressParams();
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => change((next) => next.set("show", "paid"))}>
        Paid
      </button>
      <button type="button" onClick={() => change((next) => next.set("sort", "amount"))}>
        Sort
      </button>
      <button type="button" onClick={() => navigate("/bills?sort=amount")}>
        Elsewhere
      </button>
      <button type="button" onClick={() => navigate("/bills?show=paid")}>
        Paid link
      </button>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
      <output data-testid="query">{params.toString()}</output>
    </>
  );
}

/** The table's search, a component of its own with its own hook. */
function Search() {
  const [, change] = useAddressParams();
  return (
    <button type="button" onClick={() => change((next) => next.set("q", "rent"))}>
      Search
    </button>
  );
}

function setup(entries = ["/bills"]) {
  render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <Filter />
      <Search />
    </MemoryRouter>,
  );
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const query = () => screen.getByTestId("query").textContent;

describe("useAddressParams", () => {
  it("keeps each change on top of the last", () => {
    setup();
    click("Paid");
    click("Search");
    expect(query()).toBe("show=paid&q=rent");
  });

  it("keeps both of two changes made before the page redraws, from two components", () => {
    setup();
    // One act: no render between the two changes, as on a busy machine.
    act(() => {
      click("Paid");
      click("Search");
    });
    expect(query()).toBe("show=paid&q=rent");
  });

  it("starts from the address once it has moved somewhere it never asked for", () => {
    setup();
    act(() => {
      click("Paid");
      click("Elsewhere");
    });
    expect(query()).toBe("sort=amount");
    click("Search");
    expect(query()).toBe("sort=amount&q=rent");
  });

  it("starts from the address after a link to a query it asked for on the way", () => {
    setup();
    act(() => {
      click("Paid");
      click("Search");
    });
    expect(query()).toBe("show=paid&q=rent");
    // The page drew both; a link now lands on the first one's query, and the search is gone.
    click("Paid link");
    expect(query()).toBe("show=paid");
    click("Sort");
    expect(query()).toBe("show=paid&sort=amount");
  });

  it("starts from the address after Back", () => {
    setup(["/bills?show=draft", "/bills"]);
    act(() => {
      click("Paid");
      click("Search");
    });
    click("Back");
    expect(query()).toBe("show=draft");
    click("Sort");
    expect(query()).toBe("show=draft&sort=amount");
  });

  it("keeps both of two quick changes under Strict Mode", () => {
    render(
      <StrictMode>
        <MemoryRouter initialEntries={["/bills"]}>
          <Filter />
          <Search />
        </MemoryRouter>
      </StrictMode>,
    );
    act(() => {
      click("Paid");
      click("Search");
    });
    expect(query()).toBe("show=paid&q=rent");
    click("Sort");
    expect(query()).toBe("show=paid&q=rent&sort=amount");
  });
});
