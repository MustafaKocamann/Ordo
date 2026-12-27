import { AlertDialog } from "radix-ui";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ApiError, errorMessage } from "../api";
import { t } from "../i18n";
import { focusWhenReady, type FocusAfterDelete } from "./focusAfterDelete";

/** The delete dialog. The description says what happens to linked records. A member's removal
 * uses it too, with its own button words. After a delete the button that opened it has gone with
 * its record, so every caller says where focus goes instead (`focusAfterDelete`). */
export function ConfirmDelete({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  deletedMessage,
  confirmLabel,
  busyLabel,
  focusAfterDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  onConfirm: () => Promise<unknown>;
  deletedMessage: string;
  confirmLabel?: string;
  busyLabel?: string;
  focusAfterDelete: FocusAfterDelete;
}) {
  const [busy, setBusy] = useState(false);
  const deleted = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open && !opener.current) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);
  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
      deleted.current = true;
      toast.success(deletedMessage);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? errorMessage(err) : t("Couldn't delete. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    // While a delete is in progress the dialog stays open: Esc and Cancel do nothing, since the
    // delete has been sent, and closing then would leave focus nowhere once the record went.
    <AlertDialog.Root open={open} onOpenChange={(o) => (o || !busy) && onOpenChange(o)}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <AlertDialog.Content
          className="fixed left-1/2 top-[18vh] z-50 w-[calc(100vw-32px)] max-w-md -translate-x-1/2 panel bg-raised !p-6"
          onCloseAutoFocus={(e) => {
            // After a delete, focus goes where the caller said; a new page focuses its own heading.
            // Otherwise focus goes back to the button that opened the dialog.
            e.preventDefault();
            const el = opener.current;
            opener.current = null;
            if (!deleted.current && el?.isConnected) el.focus();
            else if (focusAfterDelete !== "new page") focusWhenReady(focusAfterDelete);
            deleted.current = false;
          }}
        >
          <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-2 text-ink-muted">{description}</div>
          </AlertDialog.Description>
          <div className="mt-6 flex justify-end gap-3">
            <AlertDialog.Cancel className="btn btn-secondary" aria-disabled={busy || undefined}>
              {t("Cancel")}
            </AlertDialog.Cancel>
            <button
              type="button"
              className="btn btn-danger"
              onClick={confirm}
              aria-disabled={busy || undefined}
            >
              {busy ? (busyLabel ?? t("Deleting…")) : (confirmLabel ?? t("Delete"))}
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
