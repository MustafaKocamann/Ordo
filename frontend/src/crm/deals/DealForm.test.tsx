import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { setToday } from "../../format";
import { renderWithData } from "../testing";
import { DealForm } from "./DealForm";

setToday("2026-11-18");

function setup() {
  renderWithData(<DealForm open onClose={() => undefined} />);
  return userEvent.setup({ delay: null });
}

const probability = () => screen.getByLabelText(/^Probability/);
const closeDate = () => screen.getByLabelText(/^Close date/);
const stage = () => screen.getByLabelText(/^Stage/);

async function chooseOrg(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByLabelText(/^Organization/));
  await user.click(
    within(screen.getByRole("listbox", { hidden: false })).getByRole("option", { name }),
  );
}

describe("DealForm", () => {
  it("fills in the new stage's default probability", async () => {
    const user = setup();
    expect(probability()).toHaveValue("10");
    await user.selectOptions(stage(), "proposal");
    expect(probability()).toHaveValue("60");
    await user.selectOptions(stage(), "negotiation");
    expect(probability()).toHaveValue("80");
  });

  it("keeps a probability the user typed", async () => {
    const user = setup();
    await user.clear(probability());
    await user.type(probability(), "45");
    await user.selectOptions(stage(), "proposal");
    expect(probability()).toHaveValue("45");
  });

  it("sets the close date to today for Won or Lost, unless one was typed", async () => {
    const user = setup();
    await user.selectOptions(stage(), "won");
    expect(closeDate()).toHaveValue("2026-11-18");
    expect(probability()).toHaveValue("100");
  });

  it("keeps a typed close date when moving to Lost", async () => {
    const user = setup();
    fireEvent.change(closeDate(), { target: { value: "2026-11-10" } });
    await user.selectOptions(stage(), "lost");
    expect(closeDate()).toHaveValue("2026-11-10");
  });

  it("offers only the organization's contacts, and clears the contact when the organization changes", async () => {
    const user = setup();
    const contact = screen.getByLabelText("Main contact");
    expect(contact).toBeDisabled();
    await chooseOrg(user, "Alpha Supply");
    expect(contact).toBeEnabled();
    await user.click(contact);
    const options = within(screen.getByRole("listbox", { hidden: false }))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(options).toEqual(["No main contact", "Ann AlphaBuyer", "Andy Alpha"]);
    await user.click(screen.getByRole("option", { name: /Ann Alpha/ }));
    expect(contact).toHaveValue("Ann Alpha");
    await chooseOrg(user, "Beta Foods");
    expect(contact).toHaveValue("");
  });
});
