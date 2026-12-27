import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { applyLanguage } from "../../i18n";
import {
  ACTIVITY,
  confirmDeleteByKeyboard,
  fakeServer,
  losing,
  renderApp,
  renderWithData,
} from "../testing";
import type { Activity } from "./api";
import { Timeline } from "./Timeline";

const base: Activity = {
  id: 1,
  kind: "note",
  description: "Sent the quote",
  happened_at: "2026-11-15T09:00:00",
  contact_id: null,
  contact_name: null,
  deal_id: 101,
  deal_name: "Alpha order",
  deal_value_cents: 100000,
  organization_name: "Alpha Supply",
  contact_deleted: false,
  deal_deleted: false,
  from_stage: null,
  to_stage: null,
  follow_up_date: null,
  follow_up_done: false,
  created_at: "2026-11-15T09:05:00",
  created_by_name: "Ayşe Demir",
};
const moved: Activity = {
  ...base,
  id: 2,
  kind: "stage_change",
  description: "Moved from New to Qualified",
  from_stage: "new",
  to_stage: "qualified",
};
const followUp: Activity = {
  ...base,
  id: 3,
  description: "Call back about pricing",
  follow_up_date: "2026-11-20",
  created_by_name: null,
};

function show() {
  renderWithData(<Timeline dealId={101} />, [
    [
      ["activities", { dealId: 101, contactId: undefined }],
      [moved, followUp],
    ],
  ]);
}

describe("Timeline", () => {
  afterEach(() => applyLanguage("en"));

  it("shows a stage change as recorded, in English", () => {
    show();
    expect(screen.getByText("Moved from New to Qualified")).toBeInTheDocument();
  });

  it("shows who added each entry, or that it is sample data", () => {
    show();
    const [stageChange, note] = screen.getAllByRole("listitem");
    expect(within(stageChange).getByText("Ayşe Demir")).toBeInTheDocument();
    expect(within(note).getByText("Sample data")).toBeInTheDocument();
    expect(within(note).queryByText("Ayşe Demir")).toBeNull();
  });

  it("shows a stage change in Turkish from its stages, not the stored English", () => {
    applyLanguage("tr");
    show();
    expect(screen.getByText("Yeni aşamasından Nitelikli aşamasına taşındı")).toBeInTheDocument();
    expect(screen.queryByText("Moved from New to Qualified")).toBeNull();
  });

  it("labels the follow-up box in Turkish", () => {
    applyLanguage("tr");
    show();
    expect(
      screen.getByRole("checkbox", {
        name: '"Call back about pricing" tamamlandı olarak işaretle',
      }),
    ).toBeInTheDocument();
  });
});

describe("Timeline on a deal's page", () => {
  it("deletes an entry by keyboard, and focus goes to Log activity", async () => {
    const requests = fakeServer(losing("/activities", [ACTIVITY], 1));
    renderApp("/deals/101");
    const remove = await screen.findByRole("button", { name: 'Delete "Called about pricing"' });
    remove.focus();
    await userEvent.keyboard("{Enter}");
    await confirmDeleteByKeyboard();
    await waitFor(() => expect(screen.getByRole("button", { name: "Log activity" })).toHaveFocus());
    expect(requests.some((r) => r.method === "DELETE" && r.path === "/activities/1")).toBe(true);
    expect(screen.queryByText("Called about pricing")).not.toBeInTheDocument();
  });
});
