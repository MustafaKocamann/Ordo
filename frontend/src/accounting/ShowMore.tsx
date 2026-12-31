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
}: {
  shown: number;
  total: number;
  /** Whether another page can come: the button is there while it can. */
  more: boolean;
  loading: boolean;
  onMore: () => Promise<{ isError: boolean; error: unknown }>;
  items?: string;
}) {
  const focusAt = useRef<number | null>(null);
  useEffect(() => {
    const index = focusAt.current;
    if (index === null || shown <= index) return;
    focusAt.current = null;
    document.querySelectorAll<HTMLElement>(items)[index]?.focus();
  }, [shown, items]);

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
      <p className="text-sm text-ink-muted" aria-live="polite">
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
