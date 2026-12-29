// The Copilot panel beside the page: its header, the conversation, and the box to ask in.
import { AlertCircle, MessageSquare, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { t } from "../i18n";
import { Answer } from "./Answer";
import { useCopilotStatus } from "./api";
import { ChangeCard } from "./ChangeCard";
import { useCopilot } from "./CopilotContext";
import { ToolLine } from "./ToolLine";
import type { Entry } from "./useConversation";

const EXAMPLES = [
  "Which deals closed this month?",
  "Which follow-ups are overdue?",
  "Which open deals are late?",
];

/** The Copilot button in the top bar, just left of the user menu. */
export function CopilotButton() {
  const { open, toggle, button } = useCopilot();
  return (
    <button
      ref={button}
      type="button"
      aria-expanded={open}
      onClick={toggle}
      className={`btn btn-secondary mr-3 ${open ? "!bg-mist-tint" : ""}`}
    >
      <MessageSquare size={16} aria-hidden="true" />
      {t("Copilot")}
    </button>
  );
}

/** What the live region says for the newest entry: each tool line, card and answer. */
function announcement(entry: Entry | undefined): string {
  if (!entry) return "";
  if (entry.type === "tool") return entry.state === "running" ? "" : entry.line.text;
  if (entry.type === "card") return entry.card.heading;
  return entry.type === "user" ? "" : entry.text;
}

function Message({ entry }: { entry: Entry }) {
  const { conversation } = useCopilot();
  switch (entry.type) {
    case "user":
      return (
        <p className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-xl bg-mist-tint px-3.5 py-2.5 text-ink [overflow-wrap:anywhere]">
          {entry.text}
        </p>
      );
    case "tool":
      return <ToolLine line={entry.line} state={entry.state} error={entry.error} />;
    case "card":
      return (
        <div className="flex flex-col gap-2">
          <ChangeCard
            card={entry.card}
            state={entry.state}
            error={entry.error}
            onConfirm={() => conversation.confirm(entry.id)}
            onCancel={() => conversation.cancel(entry.id)}
          />
          {entry.line && <ToolLine line={entry.line} state="done" />}
        </div>
      );
    case "answer":
      return <Answer text={entry.text} />;
    case "notice":
      return <p className="text-[14px] text-ink-muted">{entry.text}</p>;
  }
}

function EmptyState({ fill, examples }: { fill: (text: string) => void; examples: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-ink-muted">
        {t("Ask about your deals, contacts, organizations and billing, or ask for a change.")}
      </p>
      {examples && (
        <div className="flex flex-col items-start gap-1">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="btn btn-quiet !px-2 text-left !whitespace-normal"
              onClick={() => fill(t(example))}
            >
              {t(example)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Ask({
  box,
  text,
  setText,
}: {
  box: RefObject<HTMLTextAreaElement | null>;
  text: string;
  setText: (text: string) => void;
}) {
  const { conversation } = useCopilot();
  const send = () => {
    if (!text.trim()) return;
    conversation.ask(text);
    setText("");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (!conversation.working) send();
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="flex items-end gap-2">
        <textarea
          ref={box}
          aria-label={t("Ask Copilot")}
          placeholder={t("Ask Copilot")}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          className="input min-h-[44px] resize-none"
        />
        {conversation.working ? (
          <button type="button" className="btn btn-secondary" onClick={conversation.stop}>
            {t("Stop")}
          </button>
        ) : (
          <button type="submit" className="btn btn-primary">
            {t("Send")}
          </button>
        )}
      </div>
      <p className="text-[12px] text-ink-muted">
        {t(
          "Copilot sends what it reads to an outside model through OpenRouter. Check its answers before you rely on them.",
        )}
      </p>
    </form>
  );
}

export function CopilotPanel() {
  const { close, conversation } = useCopilot();
  const status = useCopilotStatus();
  const off = status.data?.available === false;
  const headingId = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const { entries, working, error, canRetry } = conversation;

  // Opened from the button, focus goes to the box.
  useEffect(() => box.current?.focus(), []);
  // The newest stays in view.
  useEffect(() => {
    scroller.current?.scrollTo?.({ top: scroller.current.scrollHeight });
  }, [entries, working, error]);

  const [text, setText] = useState("");
  const fill = (example: string) => {
    setText(example);
    box.current?.focus();
  };

  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Esc pressed on any control inside the panel closes it; the aside itself never takes focus */}
      <aside
        id="copilot-panel"
        aria-labelledby={headingId}
        className="panel flex h-full flex-col gap-4 !p-5"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          close();
        }}
      >
        <header className="flex items-center gap-2">
          <h2 id={headingId} className="mr-auto text-[20px] font-semibold">
            {t("Copilot")}
          </h2>
          <button type="button" className="btn btn-quiet" onClick={conversation.reset}>
            {t("New conversation")}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("Close Copilot")}
            onClick={close}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div
          ref={scroller}
          className="-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1"
        >
          {entries.length === 0 && <EmptyState fill={fill} examples={!off} />}
          {entries.map((entry) => (
            <Message key={entry.id} entry={entry} />
          ))}
          {working && <p className="text-[14px] text-ink-muted">{t("Working…")}</p>}
          {error && (
            <div className="flex flex-col items-start gap-2">
              <p className="flex items-start gap-1.5 text-[14px] text-raspberry-strong">
                <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                {error}
              </p>
              {canRetry && (
                <button type="button" className="btn btn-secondary" onClick={conversation.retry}>
                  {t("Try again")}
                </button>
              )}
            </div>
          )}
        </div>
        {off ? (
          <p className="flex items-start gap-1.5 text-[14px] text-ink-muted">
            <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            {t("Copilot isn't set up. Add OPENROUTER_API_KEY to the server's settings.")}
          </p>
        ) : (
          <Ask box={box} text={text} setText={setText} />
        )}
      </aside>
      {/* Outside the aside, so the panel's own text appears once. */}
      <div data-testid="copilot-live" aria-live="polite" className="sr-only">
        {announcement(entries.at(-1))}
      </div>
    </>
  );
}
