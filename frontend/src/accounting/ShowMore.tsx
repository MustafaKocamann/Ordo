import { useEffect, useRef } from "react";
import { t } from "../i18n";

/**
 * "Showing 50 of 214" and the button that adds the next page. Once the page is in, the first new
 * item (the `index`-th match of `items` in the main area) takes focus, so the keyboard carries on
 * from there and isn't left on a button that's gone.
 */
export function ShowMore({
  shown,
  total,
  loading,
  onMore,
  items = "main article",
}: {
  shown: number;
  total: number;
  loading: boolean;
  onMore: () => unknown;
  items?: string;
}) {
  const focusAt = useRef<number | null>(null);
  useEffect(() => {
    const index = focusAt.current;
    if (index === null || shown <= index) return;
    focusAt.current = null;
    document.querySelectorAll<HTMLElement>(items)[index]?.focus();
  }, [shown, items]);

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-ink-muted" aria-live="polite">
        {t("Showing {{shown}} of {{total}}", { shown, total })}
      </p>
      {shown < total && (
        <button
          type="button"
          className="btn btn-secondary"
          aria-disabled={loading || undefined}
          onClick={() => {
            if (loading) return;
            focusAt.current = shown;
            onMore();
          }}
        >
          {t("Show more")}
        </button>
      )}
    </div>
  );
}
