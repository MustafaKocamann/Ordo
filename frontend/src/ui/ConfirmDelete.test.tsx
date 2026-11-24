import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Toaster } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { applyLanguage } from "../i18n";
import { ConfirmDelete } from "./ConfirmDelete";

async function failWith(err: unknown) {
  const user = userEvent.setup({ delay: null });
  render(
    <>
      <Toaster />
      <ConfirmDelete
        open
        onOpenChange={vi.fn()}
        title="Delete it?"
        description="Gone for good."
        deletedMessage="Deleted"
        onConfirm={() => Promise.reject(err)}
      />
    </>,
  );
  await user.click(screen.getByRole("button", { name: /^(Delete|Sil)$/ }));
}

describe("ConfirmDelete when the delete fails", () => {
  afterEach(() => applyLanguage("en"));

  it("says it couldn't delete, as before", async () => {
    await failWith(new Error("network"));
    expect(await screen.findByText("Couldn't delete. Try again.")).toBeInTheDocument();
  });

  it("says it in Turkish too", async () => {
    applyLanguage("tr");
    await failWith(new Error("network"));
    expect(await screen.findByText("Silinemedi. Yeniden deneyin.")).toBeInTheDocument();
  });

  it("shows the server's message when there is one", async () => {
    applyLanguage("tr");
    await failWith(new ApiError(404, "not_found", "Not found."));
    expect(await screen.findByText("Bulunamadı.")).toBeInTheDocument();
  });
});
