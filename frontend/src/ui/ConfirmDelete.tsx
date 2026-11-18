import { AlertDialog } from "radix-ui";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ApiError } from "../api";

/** The delete dialog. The description says what happens to linked records. */
export function ConfirmDelete({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  deletedMessage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  onConfirm: () => Promise<unknown>;
  deletedMessage: string;
}) {
  const [busy, setBusy] = useState(false);
  const deleted = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  if (open && !opener.current) opener.current = document.activeElement as HTMLElement | null;
  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
      deleted.current = true;
      toast.success(deletedMessage);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't delete. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
        <AlertDialog.Content
          className="fixed left-1/2 top-[18vh] z-50 w-[calc(100vw-32px)] max-w-md -translate-x-1/2 panel !p-6"
          onCloseAutoFocus={(e) => {
            // After a delete the button that opened it went with the record; the caller moves focus.
            // Otherwise focus goes back to that button.
            e.preventDefault();
            const el = opener.current;
            opener.current = null;
            if (!deleted.current && el?.isConnected) el.focus();
            deleted.current = false;
          }}
        >
          <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-2 text-ink-muted">{description}</div>
          </AlertDialog.Description>
          <div className="mt-6 flex justify-end gap-3">
            <AlertDialog.Cancel className="btn btn-secondary">Cancel</AlertDialog.Cancel>
            <button type="button" className="btn btn-danger" onClick={confirm} aria-disabled={busy || undefined}>
              {busy ? "Deleting…" : "Delete"}
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

/** "4 contacts", "1 deal" */
export function count(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}
