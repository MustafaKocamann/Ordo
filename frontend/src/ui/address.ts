import { useLayoutEffect } from "react";
import { useLocation, useSearchParams, type Location } from "react-router";

type Asked = { path: string; query: string };

// The queries asked for that the page hadn't drawn when last checked, oldest first, and the location
// they were checked against. There is one address, so a page and its table share one list: each
// keeping its own would let one start from what the other's change hasn't drawn yet.
let asked: Asked[] = [];
let checked: Location | null = null;

/**
 * Drops what the page has drawn. A location nobody asked for (Back, a link) drops everything.
 * Once per location, so calling it again for the same one (Strict Mode, a page and its table) does nothing.
 */
function forgetDrawn(location: Location, query: string) {
  if (checked === location) return;
  checked = location;
  const drawn = asked.findIndex((a) => a.path === location.pathname && a.query === query);
  asked = drawn === -1 ? [] : asked.slice(drawn + 1);
}

/**
 * The address's query, and `change` to edit it in place of the page's history entry.
 *
 * React Router's setSearchParams starts from the params of the last render, so a second change made
 * before the page draws the first (a filter, then the search, on a busy machine) drops the first.
 * `change` starts from the last query asked for until the page draws it.
 */
export function useAddressParams() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();

  // Checked as soon as each location is drawn, not when the next change is made: by then a link
  // may have landed on a query asked for on the way, and the changes after it would come back.
  // A layout effect runs before the next click can.
  useLayoutEffect(() => forgetDrawn(location, params.toString()), [location, params]);

  const change = (edit: (next: URLSearchParams) => void, options?: { flushSync?: boolean }) => {
    const next = new URLSearchParams(asked.at(-1)?.query ?? params);
    edit(next);
    asked.push({ path: location.pathname, query: next.toString() });
    setParams(next, { ...options, replace: true });
  };

  return [params, change] as const;
}
