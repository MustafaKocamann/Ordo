import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setToday } from "../../format";
import { renderWithData } from "../testing";
import { ActivityForm } from "./ActivityForm";

setToday("2026-11-18");

const openList = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  await user.click(screen.getByLabelText(label));
  return within(screen.getByRole("listbox", { hidden: false }))
    .getAllByRole("option")
    .map((o) => o.textContent);
};

describe("ActivityForm", () => {
  it("logged from a deal: the deal is set, its main contact preselected, and contacts limited to its organization", async () => {
    renderWithData(<ActivityForm open onClose={() => undefined} dealId={101} contactId={11} />);
    const user = userEvent.setup({ delay: null });
    expect(screen.getByLabelText("Deal")).toHaveValue("Alpha order");
    expect(screen.getByLabelText("Contact")).toHaveValue("Ann Alpha");
    expect(await openList(user, "Contact")).toEqual([
      "No contact",
      "Ann AlphaAlpha Supply",
      "Andy AlphaAlpha Supply",
    ]);
  });

  it("logged from a contact: no deal preselected, and deals limited to the contact's organization", async () => {
    renderWithData(<ActivityForm open onClose={() => undefined} contactId={21} />);
    const user = userEvent.setup({ delay: null });
    expect(screen.getByLabelText("Deal")).toHaveValue("");
    expect(await openList(user, "Deal")).toEqual(["No deal", "Beta orderBeta Foods"]);
  });

  it("a contact with no organization can't be linked to a deal, and says why", () => {
    renderWithData(<ActivityForm open onClose={() => undefined} contactId={31} />);
    expect(screen.getByLabelText("Deal")).toBeDisabled();
    expect(
      screen.getByText("This contact has no organization, so it can't be linked to a deal."),
    ).toBeInTheDocument();
  });

  it("shows Done only when there is a follow-up date", async () => {
    renderWithData(<ActivityForm open onClose={() => undefined} dealId={101} />);
    const user = userEvent.setup({ delay: null });
    expect(screen.queryByLabelText("Done")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Follow-up date"), { target: { value: "2026-11-25" } });
    expect(screen.getByLabelText("Done")).toBeInTheDocument();
    await user.click(screen.getByLabelText("Done"));
    await user.clear(screen.getByLabelText("Follow-up date"));
    expect(screen.queryByLabelText("Done")).not.toBeInTheDocument();
  });

  it("clearing the follow-up date also clears Done, so Save isn't blocked by a hidden box", async () => {
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: 1 }), { status: 201 });
    });
    renderWithData(<ActivityForm open onClose={() => undefined} dealId={101} />);
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByLabelText(/Description/));
    await user.paste("Called about pricing");
    fireEvent.change(screen.getByLabelText("Follow-up date"), { target: { value: "2026-11-25" } });
    await user.click(screen.getByLabelText("Done"));
    await user.clear(screen.getByLabelText("Follow-up date"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ follow_up_date: null, follow_up_done: false });
  });
});

afterEach(() => vi.unstubAllGlobals());
