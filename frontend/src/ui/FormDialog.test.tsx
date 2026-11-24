import { zodResolver } from "@hookform/resolvers/zod";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError } from "../api";
import { applyLanguage } from "../i18n";
import { Field, Input } from "./fields";
import { FormDialog } from "./FormDialog";

const schema = z.object({
  name: z.string().trim().min(1, "Enter a name"),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || v.includes("@"), "Enter a valid email address"),
});
type Values = z.infer<typeof schema>;

function Harness({ onSave }: { onSave: (v: Values) => Promise<unknown> }) {
  const [open, setOpen] = useState(true);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { name: "", email: "" },
  });
  const { errors } = form.formState;
  return (
    <>
      <p>{open ? "dialog open" : "dialog closed"}</p>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title="New contact"
        form={form}
        onSave={onSave}
        savedMessage="Contact saved"
      >
        <Field label="Name" required error={errors.name?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("name")}
            />
          )}
        </Field>
        <Field label="Email" error={errors.email?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("email")}
            />
          )}
        </Field>
      </FormDialog>
    </>
  );
}

function setup(onSave = vi.fn().mockResolvedValue(undefined)) {
  const router = createMemoryRouter([{ path: "/", element: <Harness onSave={onSave} /> }]);
  render(<RouterProvider router={router} />);
  return { onSave, user: userEvent.setup({ delay: null }) };
}

// The words go in at once: what these tests check is the form's reaction, not the keystrokes.
async function fill(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) {
  await user.click(field);
  await user.paste(text);
}

describe("FormDialog", () => {
  it("keeps Save enabled; an invalid save saves nothing, shows every message, counts them and focuses the first", async () => {
    const { onSave, user } = setup();
    await fill(user, screen.getByLabelText("Email"), "not-an-email");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    await user.click(save);
    expect(onSave).not.toHaveBeenCalled();
    expect(await screen.findByText("Enter a name")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 fields need fixing.");
    await waitFor(() => expect(screen.getByLabelText(/^Name/)).toHaveFocus());
    expect(screen.getByLabelText(/^Name/)).toHaveAttribute("aria-invalid", "true");
  });

  it("puts server field errors on their fields without losing what was typed", async () => {
    const onSave = vi.fn().mockRejectedValue(
      new ApiError(409, "conflict", "Another contact already uses this email", {
        email: "Another contact already uses this email",
      }),
    );
    const { user } = setup(onSave);
    await fill(user, screen.getByLabelText(/^Name/), "Dana Reyes");
    await fill(user, screen.getByLabelText("Email"), "dana@harbor.example");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Another contact already uses this email")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Dana Reyes");
    expect(screen.getByLabelText("Email")).toHaveValue("dana@harbor.example");
    expect(screen.getByText("dialog open")).toBeInTheDocument();
  });

  it("saves once even when Save is pressed twice, then closes", async () => {
    let finish: () => void = () => undefined;
    const onSave = vi.fn().mockImplementation(() => new Promise<void>((r) => (finish = r)));
    const { user } = setup(onSave);
    await fill(user, screen.getByLabelText(/^Name/), "Dana");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Saving…" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Saving…" }));
    finish();
    await screen.findByText("dialog closed");
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("asks before closing a form with changes", async () => {
    const { user } = setup();
    await fill(user, screen.getByLabelText(/^Name/), "Dana");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      await screen.findByRole("alertdialog", { name: "Discard changes?" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Dana");
    expect(screen.getByText("dialog open")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    expect(await screen.findByText("dialog closed")).toBeInTheDocument();
  });

  it("closes an untouched form without asking", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByText("dialog closed")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("warns the browser before a refresh while the form has changes", async () => {
    const { user } = setup();
    const before = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(false);
    await fill(user, screen.getByLabelText(/^Name/), "Dana");
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(true);
  });
});

describe("FormDialog in Turkish", () => {
  afterEach(() => applyLanguage("en"));

  it("shows a server message under its field in Turkish", async () => {
    applyLanguage("tr");
    const onSave = vi.fn().mockRejectedValue(
      new ApiError(409, "conflict", "An organization with this name already exists", {
        name: "An organization with this name already exists",
      }),
    );
    const { user } = setup(onSave);
    await fill(user, screen.getByLabelText(/^Name/), "Corbel Packaging");
    await user.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(await screen.findByText("Bu adda bir kuruluş zaten var")).toBeInTheDocument();
  });

  it("counts the fields to fix in Turkish", async () => {
    applyLanguage("tr");
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(await screen.findByRole("status")).toHaveTextContent("1 alanın düzeltilmesi gerekiyor.");
    expect(screen.getByText("Bir ad girin")).toBeInTheDocument();
    await fill(user, screen.getByLabelText("Email"), "x");
    await user.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("2 alanın düzeltilmesi gerekiyor."),
    );
  });
});
