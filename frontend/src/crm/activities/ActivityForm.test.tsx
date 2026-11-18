import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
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
    const user = userEvent.setup();
    expect(screen.getByLabelText("Deal")).toHaveValue("Alpha order");
    expect(screen.getByLabelText("Contact")).toHaveValue("Ann Alpha");
    expect(await openList(user, "Contact")).toEqual(["No contact", "Ann AlphaAlpha Supply", "Andy AlphaAlpha Supply"]);
  });

  it("logged from a contact: no deal preselected, and deals limited to the contact's organization", async () => {
    renderWithData(<ActivityForm open onClose={() => undefined} contactId={21} />);
    const user = userEvent.setup();
    expect(screen.getByLabelText("Deal")).toHaveValue("");
    expect(await openList(user, "Deal")).toEqual(["No deal", "Beta orderBeta Foods"]);
  });

  it("a contact with no organization can't be linked to a deal, and says why", () => {
    renderWithData(<ActivityForm open onClose={() => undefined} contactId={31} />);
    expect(screen.getByLabelText("Deal")).toBeDisabled();
    expect(screen.getByText("This contact has no organization, so it can't be linked to a deal.")).toBeInTheDocument();
  });

  it("shows Done only when there is a follow-up date", async () => {
    renderWithData(<ActivityForm open onClose={() => undefined} dealId={101} />);
    const user = userEvent.setup();
    expect(screen.queryByLabelText("Done")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Follow-up date"), "2026-11-25");
    expect(screen.getByLabelText("Done")).toBeInTheDocument();
    await user.click(screen.getByLabelText("Done"));
    await user.clear(screen.getByLabelText("Follow-up date"));
    expect(screen.queryByLabelText("Done")).not.toBeInTheDocument();
  });
});
