// The conversation with the model, held in the browser: each step sends it whole, reading tools
// run straight away, and each change waits for the person's answer, one card at a time. Every
// tool call the model makes gets exactly one tool message back, in order, whatever happens to it
// (run, failed, refused, cancelled or stopped), since OpenRouter refuses a conversation without.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, ApiError, errorMessage, refreshAll } from "../api";
import type { Stage } from "../crm/deals/api";
import { lang, t, type Lang } from "../i18n";
import { sendStep, type CopilotMessage, type ToolCall } from "./api";
import type { Card } from "./cards";
import type { CardState } from "./ChangeCard";
import {
  failure,
  prepareCall,
  type ChangeCall,
  type ReadCall,
  type ToolLine,
  type Words,
} from "./tools";

/** The most steps one question takes before Copilot gives up on it. */
export const MAX_STEPS = 10;

export type Entry =
  | { id: string; type: "user"; text: string }
  | {
      id: string;
      type: "tool";
      state: "running" | "done" | "failed" | "stopped";
      line: ToolLine;
      error?: string;
    }
  | { id: string; type: "card"; card: Card; state: CardState; error?: string; line?: ToolLine }
  | { id: string; type: "answer"; text: string }
  | { id: string; type: "notice"; text: string };

// What the model is told when a call didn't run.
const SAID_NO = { done: false, message: "The person said no. Nothing was changed." };
const STOPPED = {
  done: false,
  message: "The person stopped the question before this ran. Nothing was done.",
};
const STOPPED_WHILE_SAVING = {
  done: false,
  message:
    "The person stopped the question while this change was being saved. Read the record to see whether it was saved.",
};

type Answer = "yes" | "no" | "stopped";

/** What the conversation tells the screen, and how the screen reads the rest of Ordo. */
type Io = {
  update: (change: (entries: Entry[]) => Entry[]) => void;
  setWorking: (working: boolean) => void;
  /** `canRetry` false: sending the same conversation again can't work, so no Try again. */
  setError: (message: string | null, canRetry?: boolean) => void;
  refresh: () => void;
  words: () => Words;
  language: () => Lang;
};

export function createConversation(io: Io) {
  let messages: CopilotMessage[] = [];
  /** The calls of the last reply still without a tool message, in order. */
  let outstanding: string[] = [];
  /** The question running now; a loop from an earlier one stops at its next step. */
  let run = 0;
  let pending: { entryId: string; callId: string; resolve: (answer: Answer) => void } | null = null;
  /** The call whose change is being saved, if any. */
  let saving: string | null = null;
  let active = false;
  let lastId = 0;
  const newId = () => `entry-${++lastId}`;

  const add = (entry: Entry) => io.update((entries) => [...entries, entry]);
  const change = (id: string, edit: (entry: Entry) => Entry) =>
    io.update((entries) => entries.map((e) => (e.id === id ? edit(e) : e)));
  const setCard = (id: string, state: CardState, more: { error?: string; line?: ToolLine } = {}) =>
    change(id, (e) => (e.type === "card" ? { ...e, state, ...more } : e));
  const setTool = (id: string, edit: Partial<Extract<Entry, { type: "tool" }>>) =>
    change(id, (e) => (e.type === "tool" ? { ...e, ...edit } : e));

  /** The one tool message for a call. A call already answered (as stopped) gets no second one. */
  function answer(callId: string, content: unknown) {
    if (!outstanding.includes(callId)) return;
    outstanding = outstanding.filter((id) => id !== callId);
    messages.push({ role: "tool", tool_call_id: callId, content: JSON.stringify(content) });
  }

  async function runRead(callId: string, call: ReadCall, mine: number) {
    const id = newId();
    add({ id, type: "tool", state: "running", line: call.line(io.words()) });
    try {
      const result = await call.run();
      if (mine !== run) return;
      answer(callId, result);
      setTool(id, { state: "done", line: call.line(io.words(), result) });
    } catch (err) {
      if (mine !== run) return;
      answer(callId, failure(err));
      setTool(id, { state: "failed", error: errorMessage(err) });
    }
  }

  async function save(callId: string, call: ChangeCall, entryId: string) {
    saving = callId;
    io.setWorking(true);
    setCard(entryId, "running");
    try {
      const { result, line } = await call.apply(io.words());
      answer(callId, result);
      setCard(entryId, "confirmed", { line });
      io.refresh();
    } catch (err) {
      answer(callId, failure(err));
      setCard(entryId, "failed", { error: errorMessage(err) });
    } finally {
      saving = null;
    }
  }

  async function runChange(callId: string, call: ChangeCall, mine: number) {
    let card: Card;
    try {
      card = await call.prepare(io.words());
    } catch (err) {
      if (mine === run) answer(callId, failure(err));
      return;
    }
    if (mine !== run) return;
    const entryId = newId();
    add({ id: entryId, type: "card", card, state: "waiting" });
    io.setWorking(false);
    const said = await new Promise<Answer>((resolve) => {
      pending = { entryId, callId, resolve };
    });
    pending = null;
    // A No or a Stop was answered by whoever gave it.
    if (said === "yes") await save(callId, call, entryId);
  }

  async function runCall(call: ToolCall, mine: number) {
    // A tool that throws where it shouldn't still gets its one tool message, and the question
    // goes on, rather than stopping on "Working…" with an unhandled rejection.
    let ready: ReturnType<typeof prepareCall>;
    try {
      ready = prepareCall(call.function.name, call.function.arguments);
    } catch (err) {
      return answer(call.id, failure(err));
    }
    if (ready.kind === "problem") return answer(call.id, ready.problem);
    if (ready.kind === "read") return runRead(call.id, ready, mine);
    return runChange(call.id, ready, mine);
  }

  /** The model's next reply, or null when the question ends here (stopped, or an error shown). */
  async function nextReply(mine: number) {
    io.setWorking(true);
    try {
      const { message } = await sendStep(messages, io.language());
      return mine === run ? message : null;
    } catch (err) {
      if (mine === run) {
        io.setWorking(false);
        // Too long stays too long: only a new conversation gets past it (Copilot's M2).
        const tooLong = err instanceof ApiError && err.code === "copilot_too_long";
        io.setError(errorMessage(err), !tooLong);
      }
      return null;
    }
  }

  /** Shows a reply and runs its calls. True when the question goes on to another step. */
  async function take(reply: { content: string | null; tool_calls: ToolCall[] }, mine: number) {
    const text = reply.content?.trim() ?? "";
    const calls = reply.tool_calls;
    if (!text && !calls.length) {
      io.setWorking(false);
      io.setError(t("The model gave no answer. Try again."));
      return false;
    }
    messages.push({
      role: "assistant",
      content: reply.content,
      ...(calls.length ? { tool_calls: calls } : {}),
    });
    if (text) add({ id: newId(), type: "answer", text });
    if (!calls.length) {
      io.setWorking(false);
      return false;
    }
    outstanding = calls.map((c) => c.id);
    for (const call of calls) {
      if (mine !== run) return false;
      await runCall(call, mine);
    }
    return mine === run;
  }

  async function loop(mine: number) {
    for (let step = 0; step < MAX_STEPS; step++) {
      const reply = await nextReply(mine);
      if (!reply || !(await take(reply, mine))) return;
    }
    io.setWorking(false);
    add({
      id: newId(),
      type: "notice",
      text: t("Copilot stopped after 10 steps without an answer. Try a narrower question."),
    });
  }

  function start() {
    const mine = ++run;
    active = true;
    void loop(mine).finally(() => {
      if (mine === run) active = false;
    });
  }

  /** Ends the question where it is: a waiting card is cancelled, and every call not answered yet
   *  gets its tool message now, before anything else is added to the conversation. */
  function halt(waitingCard: unknown) {
    run++;
    active = false;
    if (pending) {
      answer(pending.callId, waitingCard);
      setCard(pending.entryId, "cancelled");
      pending.resolve("stopped");
      pending = null;
    }
    for (const callId of [...outstanding])
      answer(callId, callId === saving ? STOPPED_WHILE_SAVING : STOPPED);
    io.update((entries) =>
      entries.map((e) =>
        e.type === "tool" && e.state === "running" ? { ...e, state: "stopped" } : e,
      ),
    );
    io.setWorking(false);
  }

  return {
    ask(text: string) {
      const question = text.trim();
      if (!question) return;
      // A new message cancels a waiting change first: the person moved on without saying yes.
      halt(SAID_NO);
      io.setError(null);
      messages.push({ role: "user", content: question });
      add({ id: newId(), type: "user", text: question });
      start();
    },
    stop() {
      if (!active && !pending) return;
      halt(STOPPED);
      add({ id: newId(), type: "notice", text: t("Stopped.") });
    },
    reset() {
      halt(STOPPED);
      messages = [];
      outstanding = [];
      io.update(() => []);
      io.setError(null);
    },
    retry() {
      io.setError(null);
      start();
    },
    confirm(entryId: string) {
      if (pending?.entryId === entryId) pending.resolve("yes");
    },
    cancel(entryId: string) {
      if (pending?.entryId !== entryId) return;
      answer(pending.callId, SAID_NO);
      setCard(entryId, "cancelled");
      pending.resolve("no");
    },
  };
}

/** The stage names in the interface's language, from the stages the backend sent. */
function wordsFrom(stages: Stage[] | undefined): Words {
  return { stage: (key) => t(stages?.find((s) => s.key === key)?.name ?? key) };
}

export function useConversation() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<{ message: string; canRetry: boolean } | null>(null);
  const qc = useQueryClient();
  // Loaded here so the tool lines and cards can name the stages.
  useQuery({
    queryKey: ["stages"],
    queryFn: () => api.get<Stage[]>("/stages"),
    staleTime: Infinity,
  });
  const [conversation] = useState(() =>
    createConversation({
      update: setEntries,
      setWorking,
      setError: (message, canRetry = true) =>
        setProblem(message === null ? null : { message, canRetry }),
      refresh: () => void refreshAll(qc),
      words: () => wordsFrom(qc.getQueryData<Stage[]>(["stages"])),
      language: () => lang,
    }),
  );
  const waiting = entries.some((e) => e.type === "card" && e.state === "waiting");
  const error = problem?.message ?? null;
  const canRetry = problem?.canRetry ?? false;
  return { entries, working, waiting, error, canRetry, ...conversation };
}

export type Conversation = ReturnType<typeof useConversation>;
