import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY, DEALS, fakeServer, renderWithData, STAGES } from "../crm/testing";
import type { Card } from "./cards";
import { ChangeCard, type CardState } from "./ChangeCard";
import { prepareCall, type ChangeCall, type Words } from "./tools";

const WORDS: Words = { stage: (key) => STAGES.find((s) => s.key === key)?.name ?? key };

afterEach(() => vi.unstubAllGlobals());

function change(name: string, args: object): ChangeCall {
  const ready = prepareCall(name, JSON.stringify(args));
  if (ready.kind !== "change") throw new Error(`${name} isn't a change: ${JSON.stringify(ready)}`);
  return ready;
}

/** The card a call shows, and the requests it took to build it: reads only. */
async function cardFor(name: string, args: object, replies: Record<string, unknown> = {}) {
  const requests = fakeServer(replies);
  const card = await change(name, args).prepare(WORDS);
  expect(requests.every((r) => r.method === "GET")).toBe(true);
  return card;
}

const DEAL = { ...DEALS[0], contact_name: "Ann Alpha" };

describe("each changing tool's card", () => {
  it("move_deal: the deal's name and its stage now and after", async () => {
    expect(await cardFor("move_deal", { deal_id: 101, stage: "negotiation" })).toEqual({
      heading: "Move this deal?",
      rows: [
        { label: "Deal", after: "Alpha order" },
        { label: "Stage", before: "new", after: "negotiation", stage: true },
      ],
    });
  });

  it("update_deal: each field that changes, from its value now to the new one", async () => {
    const card = await cardFor("update_deal", {
      id: 101,
      value: 12500.5,
      close_date: "2027-01-15",
      name: "Alpha order",
    });
    expect(card).toEqual({
      heading: "Change this deal?",
      rows: [
        { label: "Value", before: "$1,000.00", after: "$12,500.50" },
        { label: "Close date", before: "1 Dec 2026", after: "15 Jan 2027" },
      ],
    });
  });

  it("update_deal: a new organization and contact by their names", async () => {
    const card = await cardFor(
      "update_deal",
      { id: 101, organization_id: 2, contact_id: 21 },
      {
        "GET /deals/101": DEAL,
        "GET /organizations/2": { id: 2, name: "Beta Foods" },
        "GET /contacts/21": { id: 21, name: "Bea Beta" },
      },
    );
    expect(card.rows).toEqual([
      { label: "Organization", before: "Alpha Supply", after: "Beta Foods" },
      { label: "Main contact", before: "Ann Alpha", after: "Bea Beta" },
    ]);
  });

  it("update_deal: a change that changes nothing is refused before any card", async () => {
    fakeServer();
    await expect(
      change("update_deal", { id: 101, probability: 10 }).prepare(WORDS),
    ).rejects.toThrow("Nothing would change: the record already has these values.");
  });

  it("update_deal: a value the deal form refuses is refused with its message", async () => {
    fakeServer();
    await expect(
      change("update_deal", { id: 101, value: -5 }).prepare(WORDS),
    ).rejects.toMatchObject({
      message: "Check the highlighted fields.",
      fields: { value: "Enter an amount of $0 or more" },
    });
  });

  it("update_contact and update_organization", async () => {
    expect(
      await cardFor("update_contact", { id: 11, email: "ann@alpha.example", status: "customer" }),
    ).toEqual({
      heading: "Change this contact?",
      rows: [
        { label: "Email", before: "ann@alpha.test", after: "ann@alpha.example" },
        { label: "Status", before: "Lead", after: "Customer" },
      ],
    });
    expect(await cardFor("update_organization", { id: 1, website: "alpha.example" })).toEqual({
      heading: "Change this organization?",
      rows: [{ label: "Website", before: "", after: "alpha.example" }],
    });
  });

  it("the four ways to add a record show the fields that will be saved", async () => {
    expect(await cardFor("create_organization", { name: "Gamma Ltd", industry: "Retail" })).toEqual(
      {
        heading: "Add this organization?",
        rows: [
          { label: "Name", after: "Gamma Ltd" },
          { label: "Industry", after: "Retail" },
        ],
      },
    );
    expect(
      await cardFor(
        "create_contact",
        { name: "Cem Gamma", organization_id: 1 },
        { "GET /organizations/1": { id: 1, name: "Alpha Supply" } },
      ),
    ).toEqual({
      heading: "Add this contact?",
      rows: [
        { label: "Name", after: "Cem Gamma" },
        { label: "Organization", after: "Alpha Supply" },
        { label: "Status", after: "Lead" },
      ],
    });
    expect(
      await cardFor(
        "create_deal",
        { name: "Gamma order", organization_id: 1, value: 2400, close_date: "2027-02-01" },
        { "GET /organizations/1": { id: 1, name: "Alpha Supply" } },
      ),
    ).toEqual({
      heading: "Add this deal?",
      rows: [
        { label: "Name", after: "Gamma order" },
        { label: "Organization", after: "Alpha Supply" },
        { label: "Stage", after: "new", stage: true },
        { label: "Value", after: "$2,400.00" },
        { label: "Probability", after: "10%" },
        { label: "Close date", after: "1 Feb 2027" },
      ],
    });
    expect(await cardFor("create_product", { name: "Bolts", unit_price: 0.25 })).toEqual({
      heading: "Add this product?",
      rows: [
        { label: "Name", after: "Bolts" },
        { label: "Unit price", after: "$0.25" },
      ],
    });
  });

  it("create_deal needs an organization the deal form accepts", async () => {
    fakeServer();
    expect(
      prepareCall("create_deal", '{"name": "X", "value": 1, "close_date": "2027-01-01"}'),
    ).toMatchObject({
      kind: "problem",
      problem: { fields: { organization_id: expect.any(String) } },
    });
  });

  it("log_activity: the activity as it will be saved, with what it's linked to", async () => {
    const card = await cardFor(
      "log_activity",
      {
        kind: "call",
        description: "Agreed the reorder",
        deal_id: 101,
        happened_at: "2026-11-17T15:30",
        follow_up_date: "2026-11-25",
      },
      { "GET /deals/101": DEAL },
    );
    expect(card).toEqual({
      heading: "Log this activity?",
      rows: [
        { label: "Type", after: "Call" },
        { label: "Description", after: "Agreed the reorder" },
        { label: "When it happened", after: "17 Nov 2026 15:30" },
        { label: "Deal", after: "Alpha order" },
        { label: "Follow-up date", after: "25 Nov 2026" },
      ],
    });
  });

  it("log_activity: one linked to nothing is refused with the form's message", async () => {
    fakeServer();
    await expect(
      change("log_activity", { kind: "note", description: "Hello" }).prepare(WORDS),
    ).rejects.toMatchObject({ fields: { deal_id: "Link this to a contact or a deal" } });
  });

  it("mark_follow_up_done: its description, its date and what it's linked to", async () => {
    const card = await cardFor(
      "mark_follow_up_done",
      { activity_id: 2 },
      { "GET /activities": [{ ...ACTIVITY, id: 2, follow_up_date: "2026-11-10" }] },
    );
    expect(card).toEqual({
      heading: "Mark this follow-up done?",
      rows: [
        { label: "Description", after: "Called about pricing" },
        { label: "Follow-up date", after: "10 Nov 2026" },
        { label: "Linked to", after: "Ann Alpha · Alpha order" },
      ],
    });
  });

  it("mark_follow_up_done: an activity that isn't there, or has no follow-up, is refused", async () => {
    fakeServer();
    await expect(change("mark_follow_up_done", { activity_id: 99 }).prepare(WORDS)).rejects.toThrow(
      "This activity doesn't exist. It may have been deleted.",
    );
    await expect(change("mark_follow_up_done", { activity_id: 1 }).prepare(WORDS)).rejects.toThrow(
      "Add a follow-up date first",
    );
  });
});

const MOVE: Card = {
  heading: "Move this deal?",
  rows: [
    { label: "Deal", after: "Alpha order" },
    { label: "Stage", before: "new", after: "negotiation", stage: true },
  ],
};

function renderCard(props: Partial<Parameters<typeof ChangeCard>[0]> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  renderWithData(
    <ChangeCard card={MOVE} state="waiting" onConfirm={onConfirm} onCancel={onCancel} {...props} />,
  );
  return { onConfirm, onCancel };
}

describe("the card on screen", () => {
  it("shows the heading, the rows and the stages as badges, and takes the focus on its heading", async () => {
    renderCard();
    const heading = await screen.findByRole("heading", { name: "Move this deal?" });
    expect(heading).toHaveFocus();
    const card = screen.getByRole("group", { name: "Move this deal?" });
    expect(within(card).getByText("Alpha order")).toBeInTheDocument();
    expect(within(card).getByText("New")).toBeInTheDocument();
    expect(within(card).getByText("Negotiation")).toBeInTheDocument();
  });

  it("Confirm and Cancel give the answer", async () => {
    const { onConfirm, onCancel } = renderCard();
    await userEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("a stray Enter on the focused heading confirms nothing", async () => {
    const { onConfirm } = renderCard();
    await screen.findByRole("heading", { name: "Move this deal?" });
    await userEvent.keyboard("{Enter}");
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("after the answer, the buttons give way to what was answered", async () => {
    renderCard({ state: "confirmed" });
    expect(await screen.findByText("Confirmed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
  });

  it("a cancelled card says so", async () => {
    renderCard({ state: "cancelled" });
    expect(await screen.findByText("Cancelled")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("while the change is saved, the buttons can't be pressed again", async () => {
    // Not disabled, which would drop the focus to the page in Chrome: aria-disabled, and a press
    // does nothing.
    const { onConfirm, onCancel } = renderCard({ state: "running" });
    const confirm = await screen.findByRole("button", { name: "Confirm" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    for (const button of [confirm, cancel]) {
      expect(button).toBeEnabled();
      expect(button).toHaveAttribute("aria-disabled", "true");
    }
    await userEvent.click(confirm);
    await userEvent.click(cancel);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("once confirmed, the card keeps the focus on its heading, and Enter or Space on a button does nothing", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    function Answering() {
      const [state, setState] = useState<CardState>("waiting");
      const confirm = () => {
        onConfirm();
        setState("running");
      };
      return <ChangeCard card={MOVE} state={state} onConfirm={confirm} onCancel={onCancel} />;
    }
    renderWithData(<Answering />);
    const user = userEvent.setup();
    const heading = await screen.findByRole("heading", { name: "Move this deal?" });
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(heading).toHaveFocus();
    for (const name of ["Confirm", "Cancel"]) {
      screen.getByRole("button", { name }).focus();
      await user.keyboard("{Enter}");
      await user.keyboard(" ");
    }
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("a change the API refused shows its message", async () => {
    renderCard({ state: "failed", error: "This deal doesn't exist. It may have been deleted." });
    expect(
      await screen.findByText("This deal doesn't exist. It may have been deleted."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
