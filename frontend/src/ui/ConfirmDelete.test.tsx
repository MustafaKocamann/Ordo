import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Toaster } from "sonner";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { applyLanguage } from "../i18n";
import { ConfirmDelete } from "./ConfirmDelete";
import type { FocusAfterDelete } from "./focusAfterDelete";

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
        focusAfterDelete={() => null}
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

/** A page with a row whose Delete opens the dialog; the row goes when the delete succeeds. */
function Page({ focusAfter }: { focusAfter: "next" | "new page" }) {
  const [gone, setGone] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const next = useRef<HTMLButtonElement>(null);
  const target: FocusAfterDelete = focusAfter === "new page" ? "new page" : () => next.current;
  return (
    <main>
      <h1 tabIndex={-1}>Things</h1>
      {!gone && (
        <button type="button" onClick={() => setDeleting(true)}>
          Delete thing
        </button>
      )}
      <button type="button" ref={next}>
        Next thing
      </button>
      {deleting && (
        <ConfirmDelete
          open
          onOpenChange={(o) => !o && setDeleting(false)}
          title="Delete it?"
          description="Gone for good."
          deletedMessage="Deleted"
          onConfirm={async () => setGone(true)}
          focusAfterDelete={target}
        />
      )}
    </main>
  );
}

async function openByKeyboard(focusAfter: "next" | "new page") {
  const user = userEvent.setup({ delay: null });
  render(<Page focusAfter={focusAfter} />);
  screen.getByRole("button", { name: "Delete thing" }).focus();
  await user.keyboard("{Enter}");
  await screen.findByRole("alertdialog");
  return user;
}

describe("ConfirmDelete's focus", () => {
  it("moves focus where the caller says once the delete is done", async () => {
    const user = await openByKeyboard("next");
    await user.tab();
    expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Next thing" })).toHaveFocus());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("leaves focus to the new page when the caller opens one", async () => {
    const user = await openByKeyboard("new page");
    await user.tab();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole("button", { name: "Next thing" })).not.toHaveFocus();
    expect(screen.getByRole("heading", { name: "Things" })).not.toHaveFocus();
  });

  it("sends focus back to the button that opened it on Cancel", async () => {
    const user = await openByKeyboard("next");
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Delete thing" })).toHaveFocus());
  });
});
