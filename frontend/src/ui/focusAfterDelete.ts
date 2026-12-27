/** Where focus goes after a delete: another page, whose heading the route change focuses, or
 * an element. A function returns `null` while its element isn't ready, such as while the deleted
 * row is still drawn because the refreshed list hasn't been drawn yet. */
export type FocusAfterDelete = "new page" | (() => HTMLElement | null);

export const WAIT_MS = 30;
export const TRIES = 60;

/**
 * Asks `target` for its element every WAIT_MS until it gives one that's on the page, and
 * focuses it. If none comes after TRIES, it focuses the page's heading, so focus never stays on
 * the body. It stops if the person moves focus somewhere meanwhile.
 */
export function focusWhenReady(target: () => HTMLElement | null) {
  let tries = 0;
  const timer = window.setInterval(() => {
    const now = document.activeElement;
    if (now && now !== document.body) return window.clearInterval(timer);
    const el = target();
    if (el?.isConnected) {
      window.clearInterval(timer);
      el.focus();
    } else if (++tries >= TRIES) {
      window.clearInterval(timer);
      document.querySelector<HTMLElement>("main h1")?.focus();
    }
  }, WAIT_MS);
}
