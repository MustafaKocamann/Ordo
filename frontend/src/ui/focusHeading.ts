/**
 * Focuses the page's heading as soon as the page draws it, however long its data takes, so
 * keyboard and screen-reader users start at the top. If the person moves focus somewhere while
 * the page loads, it stays there. Returns a function that stops waiting. `options` go to `focus()`:
 * `{ preventScroll: true }` for a page that stays where it is.
 */
export function focusHeadingWhenShown(options?: FocusOptions): () => void {
  const heading = () => document.querySelector<HTMLElement>("main h1");
  const now = heading();
  if (now) {
    now.focus(options);
    return () => {};
  }
  const stop = () => {
    watcher.disconnect();
    document.removeEventListener("focusin", stop);
  };
  const watcher = new MutationObserver(() => {
    const shown = heading();
    if (!shown) return;
    stop();
    shown.focus(options);
  });
  watcher.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("focusin", stop);
  return stop;
}
