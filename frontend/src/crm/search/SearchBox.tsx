import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useNavigate } from "react-router";
import { t } from "../../i18n";
import { useSearch, type SearchHit, type SearchResults } from "./api";

const KINDS = [
  { kind: "organizations", label: "Organizations", path: "/organizations" },
  { kind: "contacts", label: "Contacts", path: "/contacts" },
  { kind: "deals", label: "Deals", path: "/deals" },
] as const;

type Result = SearchHit & { kind: (typeof KINDS)[number]["kind"]; path: string };

const WAIT_MS = 150;
const onMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** The query, once typing has paused for WAIT_MS. */
function useSettled(text: string) {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(text), WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [text]);
  return settled;
}

/** Ctrl+K (⌘K on a Mac) focuses the box from anywhere, unless a dialog is open. */
function useShortcut(input: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const modifier = onMac() ? e.metaKey : e.ctrlKey;
      if (!modifier || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [input]);
}

const flatten = (found: SearchResults | undefined): Result[] =>
  KINDS.flatMap(({ kind, path }) =>
    (found?.[kind] ?? []).map((hit) => ({ ...hit, kind, path: `${path}/${hit.id}` })),
  );

/** The search box in the top bar: an ARIA 1.2 combobox over organizations, contacts and deals. */
export function SearchBox() {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const blurTimer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(blurTimer.current), []);
  const listId = useId();
  const navigate = useNavigate();
  const label = t("Search organizations, contacts and deals");
  useShortcut(input);

  const query = useSettled(text);
  const search = useSearch(query);
  const results = flatten(search.data);
  const showing = open && text.trim() !== "" && search.data !== undefined;
  // The results on screen may still be the previous text's, kept until the new ones arrive.
  const current = query === text && !search.isPlaceholderData;
  const nothingFound = showing && !search.isPlaceholderData && results.length === 0;

  const choose = (result: Result) => {
    setText("");
    setOpen(false);
    setActive(-1);
    navigate(result.path);
  };

  const move = (step: number) => {
    setOpen(true);
    if (results.length) setActive((i) => (i + step + results.length) % results.length);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter" && showing && current && results[active]) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      // The first Esc closes the results, a second one clears the box.
      if (showing) setOpen(false);
      else setText("");
      setActive(-1);
    }
  };

  return (
    <div className="relative w-full max-w-[480px]">
      <Search
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
      />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={showing}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showing && results[active] ? `${listId}-${active}` : undefined}
        aria-keyshortcuts={onMac() ? "Meta+K" : "Control+K"}
        autoComplete="off"
        spellCheck={false}
        placeholder={label}
        className="input pl-9 pr-16 !text-[15px]"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
        onFocus={() => window.clearTimeout(blurTimer.current)}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => setOpen(false), 120);
        }}
      />
      {!text && (
        <kbd
          aria-hidden="true"
          className="num pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md bg-page px-1.5 text-xs text-ink-muted"
        >
          {onMac() ? t("⌘K") : t("Ctrl K")}
        </kbd>
      )}
      <div
        hidden={!showing}
        className="absolute z-30 mt-1 w-full rounded-[10px] bg-raised p-1 shadow-[var(--shadow-panel),0_0_0_1px_var(--color-grid)]"
      >
        <div id={listId} role="listbox" aria-label={label}>
          {KINDS.map(({ kind, label: heading }) => {
            const hits = results.filter((result) => result.kind === kind);
            if (!hits.length) return null;
            return (
              <div key={kind} role="group" aria-labelledby={`${listId}-${kind}`}>
                <div
                  id={`${listId}-${kind}`}
                  role="presentation"
                  className="px-3 pb-1 pt-2 text-xs font-medium text-ink-muted"
                >
                  {t(heading)}
                </div>
                <ul role="none">
                  {hits.map((result) => {
                    const i = results.indexOf(result);
                    return (
                      // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the input above handles the keys and points here with aria-activedescendant
                      <li
                        key={result.path}
                        id={`${listId}-${i}`}
                        role="option"
                        aria-selected={i === active}
                        className={`cursor-pointer rounded-lg px-3 py-2 text-[15px] ${i === active ? "bg-cerulean-tint" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => choose(result)}
                      >
                        {result.name}
                        {result.hint && (
                          <span className="ml-2 text-[13px] text-ink-muted">{result.hint}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        {nothingFound && (
          <p role="status" className="px-3 py-2 text-sm text-ink-muted">
            {t('No matches for "{{query}}".', { query: text.trim() })}
          </p>
        )}
      </div>
    </div>
  );
}
