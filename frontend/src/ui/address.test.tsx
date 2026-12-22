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
      <button type="button" onClick={() => navigate("/bills?sort=amount")}>
        Elsewhere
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

function setup() {
  render(
    <MemoryRouter initialEntries={["/bills"]}>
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
});
