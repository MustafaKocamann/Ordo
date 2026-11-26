/**
 * Focuses the page's heading as soon as the page draws it, however long its data takes, so
 * keyboard and screen-reader users start at the top. Returns a function that stops waiting.
 */
export function focusHeadingWhenShown(): () => void {
  const heading = () => document.querySelector<HTMLElement>("main h1");
  const now = heading();
  if (now) {
    now.focus();
    return () => {};
  }
  const watcher = new MutationObserver(() => {
    const shown = heading();
    if (!shown) return;
    watcher.disconnect();
    shown.focus();
  });
  watcher.observe(document.body, { childList: true, subtree: true });
  return () => watcher.disconnect();
}
