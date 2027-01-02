import { AlertDialog, Dialog } from "radix-ui";
import { X } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type BaseSyntheticEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { useBlocker, type Blocker } from "react-router";
import { toast } from "sonner";
import { t } from "../i18n";
import { ApiError } from "../api";

/**
 * Calls `fill` each time the form opens, and only then. Data loaded again while it's open (a
 * teammate's change, on coming back to the tab) never replaces what's typed.
 */
export function useFillOnOpen(open: boolean, fill: () => void) {
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) fill();
    wasOpen.current = open;
  });
}

/**
 * React Router's blocker, held only while a form is open. The router keeps one blocker and uses the
 * last one registered, so a record page's closed forms each holding one warned on every link and
 * let an open form with changes be left without asking.
 */
function BlockWhileOpen({
  when,
  onChange,
}: {
  when: boolean;
  onChange: (blocker: Blocker | null) => void;
}) {
  const blocker = useBlocker(when);
  useEffect(() => onChange(blocker), [blocker, onChange]);
  useEffect(() => () => onChange(null), [onChange]);
  return null;
}

/**
 * A mouse press on a footer button leaves the focus where it is. Taking it blurs the field, whose
 * message then appears, moves the buttons and loses the click: the first press of Save on an
 * untouched form showed only the focused field's message. The click still submits, and Save then
 * shows every message and focuses the first invalid field.
 */
const keepFocus = (e: MouseEvent) => e.preventDefault();

/**
 * A form in a dialog.
 * - Save is never disabled. Pressing it on an invalid form saves nothing, shows every message,
 *   says how many fields need fixing, and focuses the first invalid field.
 * - Server field errors land on their fields; nothing typed is lost.
 * - Closing a dirty form (Cancel, ×, Esc, clicking outside, leaving the page) asks first.
 */
export function FormDialog<T extends FieldValues>({
  open,
  onClose,
  title,
  form,
  onSave,
  savedMessage,
  children,
  fieldNames = {},
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  form: UseFormReturn<T>;
  onSave: (values: T) => Promise<unknown>;
  savedMessage: string;
  children: ReactNode;
  /** API field name → form field name, where they differ (value_cents → value). */
  fieldNames?: Record<string, string>;
  width?: string;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const saving = useRef(false);
  const discarding = useRef(false);
  const dirty = open && form.formState.isDirty && !form.formState.isSubmitSuccessful;

  // Refresh and closing the tab: the browser's own dialog (spec concern 10).
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Leaving the page inside the app: held only while open (see BlockWhileOpen).
  const [blocker, setBlocker] = useState<Blocker | null>(null);
  const confirming = asking || blocker?.state === "blocked";

  // Radix returns focus only to a Dialog.Trigger; these dialogs open from code, so the opener is kept here.
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open && !opener.current) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setProblem(null);
  }

  const tryClose = () => {
    if (form.formState.isDirty) setAsking(true);
    else onClose();
  };

  const errorCount = Object.keys(form.formState.errors).filter((k) => k !== "root").length;

  const submit = (e: BaseSyntheticEvent) =>
    form.handleSubmit(
      async (values) => {
        if (saving.current) return;
        saving.current = true;
        setProblem(null);
        try {
          await onSave(values);
          toast.success(savedMessage);
          onClose();
        } catch (err) {
          if (err instanceof ApiError && Object.keys(err.fields).length) {
            let first = true;
            for (const [apiName, message] of Object.entries(err.fields)) {
              const name = (fieldNames[apiName] ?? apiName) as Path<T>;
              form.setError(name, { type: "server", message }, { shouldFocus: first });
              first = false;
            }
            setProblem(err.status === 409 ? null : err.message);
          } else {
            setProblem(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
          }
        } finally {
          saving.current = false;
        }
      },
      () => setProblem(null),
    )(e);

  return (
    <>
      {open && <BlockWhileOpen when={dirty} onChange={setBlocker} />}
      <Dialog.Root open={open} onOpenChange={(next) => (next ? null : tryClose())}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
          <Dialog.Content
            aria-describedby={undefined}
            className={`fixed left-1/2 top-[8vh] z-50 w-[calc(100vw-32px)] ${width} -translate-x-1/2 panel bg-raised !p-0 max-h-[84vh] flex flex-col`}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              const el = opener.current;
              opener.current = null;
              if (el?.isConnected) el.focus();
            }}
            onEscapeKeyDown={(e) => {
              // Esc in an open combobox closes its list, not the dialog.
              if (document.activeElement?.getAttribute("aria-expanded") === "true")
                e.preventDefault();
            }}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              const first = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(
                "input, textarea, select, [role=radio][tabindex='0']",
              );
              first?.focus();
            }}
          >
            <div className="flex items-center justify-between px-6 pt-5 pb-3">
              <Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title>
              <button
                type="button"
                className="icon-btn"
                aria-label={t("Close")}
                onMouseDown={keepFocus}
                onClick={tryClose}
              >
                <X size={18} />
              </button>
            </div>
            <form noValidate onSubmit={submit} className="flex min-h-0 flex-col">
              <div className="flex flex-col gap-4 overflow-y-auto px-6 py-2">{children}</div>
              <div className="flex flex-col gap-3 px-6 pt-4 pb-5">
                <div aria-live="polite" role="status" className="text-sm">
                  {errorCount > 0 && (
                    <p className="font-medium text-raspberry-strong">
                      {t("{{count}} fields need fixing.", { count: errorCount })}
                    </p>
                  )}
                  {problem && <p className="font-medium text-raspberry-strong">{t(problem)}</p>}
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onMouseDown={keepFocus}
                    onClick={tryClose}
                  >
                    {t("Cancel")}
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    onMouseDown={keepFocus}
                    aria-disabled={form.formState.isSubmitting || undefined}
                  >
                    {form.formState.isSubmitting ? t("Saving…") : t("Save")}
                  </button>
                </div>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <AlertDialog.Root
        open={confirming}
        onOpenChange={(next) => {
          setAsking(next);
          // Keep editing or Esc: stay on this page. Discard lets the navigation go on itself.
          if (!next && !discarding.current && blocker?.state === "blocked") blocker.reset();
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-[60] bg-scrim" />
          <AlertDialog.Content
            className="fixed left-1/2 top-[20vh] z-[70] w-[calc(100vw-32px)] max-w-sm -translate-x-1/2 panel bg-raised"
            onCloseAutoFocus={(e) => {
              // After Discard the form is gone; the form dialog itself returns focus to its opener.
              if (discarding.current) e.preventDefault();
              discarding.current = false;
            }}
          >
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
                onClick={() => {
                  discarding.current = true;
                  form.reset();
                  onClose();
                  if (blocker?.state === "blocked") blocker.proceed();
                }}
              >
                {t("Discard")}
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
