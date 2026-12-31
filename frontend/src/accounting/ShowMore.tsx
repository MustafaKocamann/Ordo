import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { errorMessage } from "../api";
import { t } from "../i18n";

/**
 * "Showing 50 of 214" and the button that adds the next page. Once the page is in, the first new
 * item (the `index`-th match of `items` in the main area) takes focus, so the keyboard carries on
 * from there and isn't left on a button that's gone. If the page doesn't come, a toast says so and
 * what's shown stays, with the button there to try again.
 */
export function ShowMore({
  shown,
  total,
  more,
  loading,
  onMore,
  items = "main article",
  focusTarget,
}: {
  shown: number;
  total: number;
  /** Whether another page can come: the button is there while it can. */
  more: boolean;
  loading: boolean;
  onMore: () => Promise<{ isError: boolean; error: unknown }>;
  items?: string;
  /** The element that takes focus when item `index` is the first new one, where the page's own order isn't the load order (the panel's entries sit under headings). Instead of `items`. */
  focusTarget?: (index: number) => HTMLElement | null | undefined;
}) {
  const focusAt = useRef<number | null>(null);
  useEffect(() => {
    const index = focusAt.current;
    if (index === null) return;
    // The first new item takes focus. A page that added nothing takes the button away too (an entry
    // added above the cursor leaves the total ahead of what can be reached), so the last item shown does.
    const grew = shown > index;
    if (!grew && more) return;
    focusAt.current = null;
    const at = grew ? index : shown - 1;
    const target = focusTarget
      ? focusTarget(at)
      : document.querySelectorAll<HTMLElement>(items)[at];
    target?.focus();
  }, [shown, more, items, focusTarget]);

  const loadMore = async () => {
    focusAt.current = shown;
    const result = await onMore();
    // eslint-disable-next-line no-restricted-syntax -- the result of this one fetch, not what the screen draws
    if (!result.isError) return;
    focusAt.current = null;
    toast.error(errorMessage(result.error));
  };

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="num text-sm text-ink-muted" aria-live="polite">
        {t("Showing {{shown}} of {{total}}", { shown, total })}
      </p>
      {more && (
        <button
          type="button"
          className="btn btn-secondary"
          aria-disabled={loading || undefined}
          onClick={() => {
            if (!loading) void loadMore();
          }}
        >
          {t("Show more")}
        </button>
      )}
    </div>
  );
}
