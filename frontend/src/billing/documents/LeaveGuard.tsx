import { AlertDialog } from "radix-ui";
import { useEffect } from "react";
import { useBlocker } from "react-router";
import { t } from "../../i18n";

/**
 * Leaving a page with unsaved changes asks first, as closing a form dialog does: the browser's
 * own dialog on a refresh or closing the tab, Ordo's on going to another screen.
 * `dirty` is read when the navigation starts, so a save just before it lets it through.
 */
export function LeaveGuard({ dirty }: { dirty: () => boolean }) {
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!dirty()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    return currentLocation.pathname !== nextLocation.pathname && dirty();
  });

  return (
    <AlertDialog.Root
      open={blocker.state === "blocked"}
      onOpenChange={(open) => !open && blocker.state === "blocked" && blocker.reset()}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[60] bg-scrim" />
        <AlertDialog.Content className="fixed left-1/2 top-[20vh] z-[70] w-[calc(100vw-32px)] max-w-sm -translate-x-1/2 panel bg-raised">
          <AlertDialog.Title className="text-lg font-semibold">
            {t("Discard changes?")}
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-1 text-ink-muted">
            {t("What you've typed in this form will be lost.")}
          </AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-3">
            <AlertDialog.Cancel className="btn btn-secondary">
              {t("Keep editing")}
            </AlertDialog.Cancel>
            <AlertDialog.Action
              className="btn btn-danger"
              onClick={() => blocker.state === "blocked" && blocker.proceed()}
            >
              {t("Discard")}
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
