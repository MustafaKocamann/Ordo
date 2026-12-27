import { Check, ChevronDown } from "lucide-react";
import { fold } from "../format";
import { t } from "../i18n";
import {
  forwardRef,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";

/** Label, control, and the message under it. The control gets the ids it needs through render props. */
export function Field({
  label,
  required,
  error,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: ReactNode;
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy =
    [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {required && (
          <span className="text-raspberry-strong" aria-hidden="true">
            {" "}
            *
          </span>
        )}
        {required && <span className="sr-only"> ({t("required")})</span>}
      </label>
      {children({ id, describedBy, invalid: !!error })}
      {hint && !error && (
        <p id={hintId} className="text-[13px] text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-[13px] font-medium text-raspberry-strong">
          {t(error)}
        </p>
      )}
    </div>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  invalid?: boolean;
  prefix?: string;
  suffix?: string;
};

/** A text input, optionally with a "$" prefix or "%" suffix. Works with react-hook-form's register(). */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, prefix, suffix, className = "", ...rest },
  ref,
) {
  const input = (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={`input ${prefix ? "pl-7" : ""} ${suffix ? "pr-8" : ""} ${className}`}
      {...rest}
    />
  );
  if (!prefix && !suffix) return input;
  return (
    <div className="relative">
      {prefix && (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted">
          {prefix}
        </span>
      )}
      {input}
      {suffix && (
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted">
          {suffix}
        </span>
      )}
    </div>
  );
});

export type Option<V> = { value: V; label: string; hint?: string };

/**
 * A combobox: type to filter, arrows to move, Enter to choose, Esc to close.
 * With allowFree, whatever is typed is the value (used for industry suggestions).
 */
export const Combobox = forwardRef<
  HTMLInputElement,
  {
    id?: string;
    describedBy?: string;
    invalid?: boolean;
    options: Option<number | string>[];
    value: number | string | null;
    onChange: (value: number | string | null) => void;
    onBlur?: () => void;
    placeholder?: string;
    disabled?: boolean;
    allowFree?: boolean;
    noneLabel?: string;
    emptyText?: string;
  }
>(function Combobox(
  {
    id,
    describedBy,
    invalid,
    options,
    value,
    onChange,
    onBlur,
    placeholder,
    disabled,
    allowFree,
    noneLabel,
    emptyText,
  },
  ref,
) {
  const listId = useId();
  const selected = options.find((o) => o.value === value);
  const shown = allowFree ? String(value ?? "") : (selected?.label ?? "");
  const [text, setText] = useState<string | null>(null); // null = not typing
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const blurTimer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(blurTimer.current), []); // no state updates after it closes

  const items = useMemo(() => {
    const q = fold((text ?? "").trim());
    const list: Option<number | string | null>[] = options.filter(
      (o) => !q || fold(o.label).includes(q),
    );
    if (noneLabel && !q) list.unshift({ value: null, label: noneLabel });
    return list;
  }, [options, text, noneLabel]);

  const choose = (o: Option<number | string | null>) => {
    onChange(o.value);
    setText(null);
    setOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(
          Math.max(
            0,
            items.findIndex((o) => o.value === value),
          ),
        );
        return;
      }
      setActive((i) =>
        items.length ? (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length : 0,
      );
    } else if (e.key === "Enter") {
      if (open && items[active]) {
        e.preventDefault();
        choose(items[active]);
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setText(null);
      }
    }
  };

  const activeId = open && items[active] ? `${listId}-${active}` : undefined;

  return (
    <div className="relative">
      <input
        ref={ref}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        // The caller's prop, passed on; each caller says why its own is off before use.
        // eslint-disable-next-line no-restricted-syntax -- the caller's prop
        disabled={disabled}
        placeholder={placeholder}
        className="input pr-9"
        value={text ?? shown}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
          if (allowFree) onChange(e.target.value);
        }}
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => {
            setOpen(false);
            setText(null);
            onBlur?.();
          }, 120);
        }}
        onFocus={() => window.clearTimeout(blurTimer.current)}
      />
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
      />
      <ul
        id={listId}
        role="listbox"
        hidden={!open}
        className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-[10px] bg-raised p-1 shadow-[var(--shadow-panel),0_0_0_1px_var(--color-grid)]"
      >
        {items.length === 0 && (
          <li className="px-3 py-2 text-sm text-ink-muted">
            {allowFree ? t("New value") : t(emptyText ?? "No matches")}
          </li>
        )}
        {items.map((o, i) => (
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the input above handles the keys and points here with aria-activedescendant
          <li
            key={String(o.value)}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={o.value === value}
            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-[15px] ${i === active ? "bg-cerulean-tint" : ""} ${o.value === null ? "text-ink-muted" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(o)}
          >
            <span>
              {o.label}
              {o.hint && <span className="ml-2 text-[13px] text-ink-muted">{o.hint}</span>}
            </span>
            {o.value === value && (
              <Check size={15} aria-hidden="true" className="text-sea-green-text" />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
});

/** A segmented control: one tab stop as a radio group, arrow keys to change. */
export function Segmented<V extends string>({
  label,
  options,
  value,
  onChange,
  onPanel = false,
  id,
  describedBy,
}: {
  label: string;
  /** `lang` marks an option written in another language, so a screen reader says it right. */
  options: { value: V; label: ReactNode; lang?: string }[];
  value: V;
  onChange: (v: V) => void;
  onPanel?: boolean;
  id?: string;
  describedBy?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const move = (to: number) => {
    const i = (to + options.length) % options.length;
    onChange(options[i].value);
    refs.current[i]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      id={id}
      aria-describedby={describedBy}
      className={`seg ${onPanel ? "on-panel" : ""}`}
    >
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          lang={o.lang}
          aria-checked={o.value === value}
          tabIndex={i === index ? 0 : -1}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
              e.preventDefault();
              move(index + 1);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
              e.preventDefault();
              move(index - 1);
            }
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
