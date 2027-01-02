import { focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stopAuth } from "../auth";
import { fakeServer, renderApp, status, type FakeRequest } from "../crm/testing";
import { applyLanguage } from "../i18n";
import type { Entry } from "./api";

afterEach(() => {
  cleanup();
  stopAuth();
  vi.unstubAllGlobals();
  applyLanguage("en");
  localStorage.clear();
  focusManager.setFocused(undefined);
});

const FAILED = status(500, {
  error: { code: "server_error", message: "Something went wrong. Try again.", fields: {} },
});

async function comeBackToTheTab() {
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

/** Entry n, newest first: entry 8 is the newest. */
const entry = (n: number): Entry => ({
  id: n,
  entry_date: `2026-${String(Math.ceil(n / 6)).padStart(2, "0")}-01`,
  event: n % 2 ? "invoice_issued" : "bill_paid",
  reverses_id: null,
  created_at: "2026-11-01T10:00:00",
  created_by: null,
  lines:
    n % 2
      ? [
          { account: "receivable", debit_cents: 10_000, credit_cents: 0 },
          { account: "revenue", debit_cents: 0, credit_cents: 10_000 },
        ]
      : [
          { account: "payable", debit_cents: 5_000, credit_cents: 0 },
          { account: "cash", debit_cents: 0, credit_cents: 5_000 },
        ],
  source:
    n % 2
      ? { kind: "invoice", id: n, label: `INV-${String(n).padStart(4, "0")}`, exists: true }
      : { kind: "bill", id: n, label: `Allied Steel Mills ASM-${n}`, exists: true },
});

const ALL = Array.from({ length: 8 }, (_, i) => entry(8 - i));
/** The server's page is 50 entries; here 5, so a test draws few. The page shows what it's sent. */
const PAGE = 5;

const params = (r: FakeRequest) => new URL(r.path, "http://ordo.test").searchParams;
const journalRequests = (requests: FakeRequest[]) =>
  requests.filter((r) => r.path.startsWith("/accounting/journal")).map(params);

/** The journal with entry 8 swapped for `newest`, as it opens; a request for entry 3 gets that one. */
function serveAndRender(newest: Entry) {
  serveJournal((q) => (q.get("entry") === "3" ? [entry(3)] : [newest, ...ALL.slice(1)]));
  return renderApp("/accounting/journal");
}

/** The journal as the server pages it; `matching` stands in for its filters. */
function serveJournal(
  matching: (q: URLSearchParams) => Entry[] = () => ALL,
  claimedTotal?: (kept: Entry[]) => number,
) {
  return fakeServer({
    "GET /accounting/journal": (r: FakeRequest) => {
      const q = params(r);
      const kept = matching(q);
      // A page starts after the entry the cursor names, as the server's does (newest first).
      const date = q.get("before_date");
      const after =
        date === null
          ? kept
          : kept.filter(
              (e) =>
                e.entry_date < date || (e.entry_date === date && e.id < Number(q.get("before_id"))),
            );
      const offset = Number(q.get("offset") ?? 0);
      return {
        total: claimedTotal?.(kept) ?? kept.length,
        entries: after.slice(offset, offset + PAGE),
      };
    },
  });
}

const entries = () => screen.getAllByRole("article");

describe("the Journal", () => {
  it("lists the entries newest first, a page at a time, and Show more adds the next ones", async () => {
    const requests = serveJournal();
    renderApp("/accounting/journal");
    const count = await screen.findByText("Showing 5 of 8");
    expect(count).toHaveClass("num"); // the count is in JetBrains Mono, as every figure is
    expect(entries()).toHaveLength(5);
    expect(entries()[0]).toHaveAccessibleName("Bill Allied Steel Mills ASM-8 paid");
    expect(entries()[1]).toHaveAccessibleName("Invoice INV-0007 issued");
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Showing 8 of 8")).toBeInTheDocument();
    expect(entries()).toHaveLength(8);
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
    // The second page starts after the fifth entry shown, with no offset.
    expect(journalRequests(requests).map((q) => [q.get("before_id"), q.get("offset")])).toEqual([
      [null, null],
      ["4", null],
    ]);
    // The first of the new entries takes focus, so the keyboard carries on from there.
    expect(entries()[5]).toHaveFocus();
  });

  it("shows each entry once when one is added between two pages", async () => {
    let list = ALL;
    serveJournal(() => list);
    renderApp("/accounting/journal");
    await screen.findByText("Showing 5 of 8");
    // A teammate's entry, the newest, lands in what is loaded: an offset of 5 would repeat entry 4.
    list = [entry(9), ...ALL];
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Showing 8 of 9")).toBeInTheDocument();
    const names = entries().map((e) => e.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(names.length);
    expect(screen.queryByRole("button", { name: "Show more" })).toBeInTheDocument();
  });

  it("takes the button away once a page comes back empty, though the total says more", async () => {
    // One more match than can be reached (it sorts above the page the cursor follows).
    serveJournal(
      () => ALL,
      (kept) => kept.length + 1,
    );
    renderApp("/accounting/journal");
    await screen.findByText("Showing 5 of 9");
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Showing 8 of 9")).toBeInTheDocument();
    // By keyboard: the button goes with nothing new to focus, and the focus must not fall to the page.
    screen.getByRole("button", { name: "Show more" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Show more" })).toBeNull());
    await waitFor(() => expect(entries().at(-1)).toHaveFocus());
  });

  it("sends the account, the dates and the search, and keeps them in the address", async () => {
    const requests = serveJournal(() => ALL.slice(0, 3));
    const router = renderApp("/accounting/journal");
    await screen.findByText("Showing 3 of 3");
    await userEvent.selectOptions(screen.getByLabelText("Account"), "Cash");
    // A date is picked whole, as the browser's date picker sets it.
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-10-31" } });
    await waitFor(() => {
      const last = journalRequests(requests).at(-1);
      expect(last?.get("account")).toBe("cash");
      expect(last?.get("from")).toBe("2026-10-01");
      expect(last?.get("to")).toBe("2026-10-31");
    });
    expect(router.state.location.search).toBe("?account=cash&from=2026-10-01&to=2026-10-31");
  });

  it("keeps both dates when the second is picked before the page has drawn the first", async () => {
    serveJournal();
    const router = renderApp("/accounting/journal");
    await screen.findByText("Showing 5 of 8");
    // One act: no render between the two changes, as on a busy machine.
    act(() => {
      fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-06" } });
      fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-14" } });
    });
    await waitFor(() =>
      expect(router.state.location.search).toBe("?from=2026-11-06&to=2026-11-14"),
    );
  });

  it("keeps a date as it is typed while the address catches up, and writes it once typing pauses", async () => {
    const requests = serveJournal(() => ALL.slice(0, 3));
    const router = renderApp("/accounting/journal");
    await screen.findByText("Showing 3 of 3");
    for (const label of ["From", "To"]) {
      const field = screen.getByLabelText(label) as HTMLInputElement;
      // Chrome reports each part as it is typed ("2026-01-01" after a 1 in the month, "2026-12-01"
      // after the 2), and a field that is put back under the typing starts its parts over: typing 12
      // gave 02. So the field shows what was typed at once, whatever the address has drawn.
      const [first, second] =
        label === "From" ? ["2026-01-01", "2026-12-01"] : ["2026-12-05", "2026-12-31"];
      // Read inside the act, before the page has drawn the address the change asks for.
      const shown: string[] = [];
      await act(async () => {
        fireEvent.change(field, { target: { value: first } });
        shown.push(field.value);
        fireEvent.change(field, { target: { value: second } });
        shown.push(field.value);
      });
      expect(shown).toEqual([first, second]);
      expect(field.value).toBe(second);
      // One write for the pause, not one for each part.
      await waitFor(() => expect(router.state.location.search).toContain(`=${second}`));
    }
    expect(router.state.location.search).toBe("?from=2026-12-01&to=2026-12-31");
    expect(journalRequests(requests).at(-1)?.get("from")).toBe("2026-12-01");
    expect(journalRequests(requests).at(-1)?.get("to")).toBe("2026-12-31");
  });

  it("shows the address's dates in the fields after a link or Back changes them", async () => {
    serveJournal(() => ALL.slice(0, 3));
    const router = renderApp("/accounting/journal?from=2026-10-01&to=2026-11-30");
    const from = (await screen.findByLabelText("From")) as HTMLInputElement;
    const to = screen.getByLabelText("To") as HTMLInputElement;
    expect([from.value, to.value]).toEqual(["2026-10-01", "2026-11-30"]);
    await act(() => router.navigate("/accounting/journal"));
    expect([from.value, to.value]).toEqual(["", ""]);
    await act(() => router.navigate(-1));
    expect([from.value, to.value]).toEqual(["2026-10-01", "2026-11-30"]);
  });

  it("says the To must be on or after the From, and asks for nothing until it is", async () => {
    const requests = serveJournal();
    renderApp("/accounting/journal");
    await screen.findByText("Showing 5 of 8");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
    expect(await screen.findByText("Choose a date on or after the From date")).toBeInTheDocument();
    expect(screen.getByLabelText("To")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("To")).toHaveAttribute("min", "2026-12-01");
    expect(screen.getByText("No entries match these filters.")).toBeInTheDocument();
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    const both = journalRequests(requests).filter((q) => q.get("from") && q.get("to"));
    expect(both).toEqual([]);
  });

  it("keeps the entries it shows when loading them again fails", async () => {
    let calls = 0;
    fakeServer({
      "GET /accounting/journal": () =>
        ++calls === 1 ? { total: 8, entries: ALL.slice(0, PAGE) } : FAILED,
    });
    renderApp("/accounting/journal");
    await screen.findByText("Showing 5 of 8");
    await comeBackToTheTab();
    await waitFor(() => expect(calls).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    expect(entries()).toHaveLength(5);
  });

  it("keeps the entries it shows when Show more fails, and says so", async () => {
    fakeServer({
      "GET /accounting/journal": (r: FakeRequest) =>
        params(r).get("before_id") === null ? { total: 8, entries: ALL.slice(0, PAGE) } : FAILED,
    });
    renderApp("/accounting/journal");
    await screen.findByText("Showing 5 of 8");
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeInTheDocument();
    expect(screen.queryByText("Something went wrong on this page.")).toBeNull();
    expect(entries()).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Show more" })).toBeInTheDocument();
  });

  it("opens with the filters in the address", async () => {
    const requests = serveJournal();
    renderApp("/accounting/journal?account=expense_rent&q=allied");
    await screen.findByText("Showing 5 of 8");
    expect(screen.getByLabelText("Account")).toHaveValue("expense_rent");
    expect(screen.getByRole("searchbox", { name: "Search the journal" })).toHaveValue("allied");
    const [first] = journalRequests(requests);
    expect(first.get("account")).toBe("expense_rent");
    expect(first.get("q")).toBe("allied");
  });

  it("waits for typing to pause, then sends the search with the events its words name", async () => {
    const requests = serveJournal(() => ALL.slice(0, 3));
    renderApp("/accounting/journal");
    await screen.findByText("Showing 3 of 3");
    await userEvent.type(screen.getByRole("searchbox", { name: "Search the journal" }), "paid");
    await waitFor(() => expect(journalRequests(requests).at(-1)?.get("q")).toBe("paid"));
    const searches = journalRequests(requests).filter((q) => q.has("q"));
    expect(searches.map((q) => q.get("q"))).toEqual(["paid"]);
    expect(searches[0].get("events")?.split(",").sort()).toEqual([
      "bill_paid",
      "bill_paid_reversed",
      "invoice_paid",
      "invoice_paid_reversed",
    ]);
  });

  it("shows the address's search in the box after a link or Back changes it", async () => {
    serveJournal(() => ALL.slice(0, 3));
    const router = renderApp("/accounting/journal?q=allied");
    const box = await screen.findByRole("searchbox", { name: "Search the journal" });
    expect(box).toHaveValue("allied");
    await act(() => router.navigate("/accounting/journal"));
    expect(box).toHaveValue("");
    await act(() => router.navigate(-1));
    expect(box).toHaveValue("allied");
  });

  it("keeps what is typed when the address catches up with an earlier word", async () => {
    const requests = serveJournal(() => ALL.slice(0, 3));
    const router = renderApp("/accounting/journal");
    const box = await screen.findByRole("searchbox", { name: "Search the journal" });
    // One act: "a" settles into the address while "ab" is already typed, and the page draws
    // the two together, as on a busy machine.
    await act(async () => {
      fireEvent.change(box, { target: { value: "a" } });
      await new Promise((resolve) => setTimeout(resolve, 250));
      fireEvent.change(box, { target: { value: "ab" } });
    });
    expect(box).toHaveValue("ab");
    await waitFor(() => expect(router.state.location.search).toBe("?q=ab"));
    expect(box).toHaveValue("ab");
    expect(journalRequests(requests).at(-1)?.get("q")).toBe("ab");
  });

  it("opens on one entry from the address, says so, and has a way back to every entry", async () => {
    const requests = serveJournal((q) => (q.get("entry") === "7" ? [entry(7)] : ALL));
    const router = renderApp("/accounting/journal?entry=7");
    expect(await screen.findByText("Showing 1 of 1")).toBeInTheDocument();
    expect(journalRequests(requests)[0].get("entry")).toBe("7");
    expect(screen.getByText("Showing only entry 7")).toBeInTheDocument();
    // By keyboard: the link goes with the notice, and the focus must not fall to the page.
    screen.getByRole("link", { name: "Show every entry" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByText("Showing 5 of 8")).toBeInTheDocument();
    expect(router.state.location.search).toBe("");
    expect(screen.queryByText("Showing only entry 7")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Journal" })).toHaveFocus();
  });

  it("hands the focus to the page's heading when the entry a link reverses is not on the page", async () => {
    // Entry 8 reverses entry 3, which this page of 5 doesn't hold, so the link opens that entry in
    // the Journal: only the query changes, and the link goes with it.
    const reversing = { ...entry(8), event: "invoice_issued_reversed" as const, reverses_id: 3 };
    const router = serveAndRender(reversing);
    (await screen.findByRole("link", { name: "Reverses entry 3" })).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(router.state.location.search).toBe("?entry=3"));
    const heading = await screen.findByRole("heading", { level: 1, name: "Journal" });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("says no entries match for an entry that isn't a number, and asks the server for nothing", async () => {
    for (const bad of ["abc", "0", "99999999999999999999"]) {
      const requests = serveJournal();
      renderApp(`/accounting/journal?entry=${bad}`);
      expect(await screen.findByText("No entries match these filters.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Show every entry" })).toBeInTheDocument();
      expect(journalRequests(requests)).toEqual([]);
      cleanup();
    }
  });

  it("says no entries match when the other filters leave the entry out, with the way back", async () => {
    serveJournal((q) => (q.get("entry") ? [] : ALL));
    renderApp("/accounting/journal?entry=7&account=cash");
    expect(await screen.findByText("No entries match these filters.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show every entry" })).toBeInTheDocument();
  });

  it("says when no entry matches the filters", async () => {
    serveJournal((q) => (q.get("account") === "tax_payable" ? [] : ALL));
    renderApp("/accounting/journal");
    await screen.findByText("Showing 5 of 8");
    await userEvent.selectOptions(screen.getByLabelText("Account"), "Tax payable");
    expect(await screen.findByText("No entries match these filters.")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("says when the books have no entries yet", async () => {
    serveJournal(() => []);
    renderApp("/accounting/journal");
    expect(await screen.findByText("No entries yet.")).toBeInTheDocument();
  });

  it("names the accounts in the chart's order", async () => {
    serveJournal();
    renderApp("/accounting/journal");
    await screen.findByText("Showing 5 of 8");
    // The select is named by its label alone, not by the option it shows.
    const options = within(screen.getByRole("combobox", { name: "Account" })).getAllByRole(
      "option",
    );
    expect(options).toHaveLength(18);
    expect(options.slice(0, 4).map((o) => o.textContent)).toEqual([
      "All accounts",
      "Cash",
      "Receivable",
      "Payable",
    ]);
    // Last, after the sixteen: the Balance sheet's Profit to date links to it.
    expect(options.at(-1)).toHaveTextContent("Revenue and expenses");
  });

  it("sends Revenue and expenses as one choice, and opens with it from the address", async () => {
    const requests = serveJournal();
    const router = renderApp("/accounting/journal?account=revenue_and_expenses&to=2026-11-30");
    await screen.findByText("Showing 5 of 8");
    expect(screen.getByLabelText("Account")).toHaveDisplayValue("Revenue and expenses");
    const [first] = journalRequests(requests);
    expect(first.get("account")).toBe("revenue_and_expenses");
    expect(first.get("to")).toBe("2026-11-30");
    await userEvent.selectOptions(screen.getByLabelText("Account"), "Cash");
    await userEvent.selectOptions(screen.getByLabelText("Account"), "Revenue and expenses");
    await waitFor(() =>
      expect(router.state.location.search).toBe("?account=revenue_and_expenses&to=2026-11-30"),
    );
  });

  it("reads in Turkish", async () => {
    applyLanguage("tr");
    serveJournal();
    renderApp("/accounting/journal");
    const count = await screen.findByText("8 kaydın 5 tanesi gösteriliyor");
    expect(count).toBeInTheDocument();
    expect(count).toHaveClass("num"); // the count is in JetBrains Mono, as every figure is
    expect(entries()[1]).toHaveAccessibleName("INV-0007 nolu fatura kesildi");
    expect(screen.getByRole("searchbox", { name: "Yevmiye defterinde ara" })).toBeInTheDocument();
    expect(screen.getByLabelText("Hesap")).toHaveDisplayValue("Tüm hesaplar");
    expect(screen.getByLabelText("Başlangıç")).toBeInTheDocument();
    expect(screen.getByLabelText("Bitiş")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Daha fazla göster" })).toBeInTheDocument();
  });

  it("puts focus on its heading when reached from another page", async () => {
    serveJournal();
    renderApp("/accounting/profit-and-loss");
    const nav = await screen.findByRole("navigation", { name: "Accounting" });
    await userEvent.click(within(nav).getByRole("link", { name: "Journal" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Journal" });
    await waitFor(() => expect(heading).toHaveFocus());
  });
});
