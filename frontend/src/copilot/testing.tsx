// Test helpers: a scripted model behind the fake backend's /api/copilot/step.
import type { FakeRequest } from "../crm/testing";
import type { CopilotMessage } from "./api";

/** One reply of the model: an answer, tool calls (arguments as an object, or text as sent), or
 *  both. A reply made with status() from crm/testing is an error instead. */
export type Scripted =
  | { content?: string | null; calls?: { name: string; args: object | string }[] }
  | { __status: number; body: unknown };

export type Step = { messages: CopilotMessage[]; language: string };

/**
 * Answers each step in order from `replies`, as the backend would pass the model's reply on. A
 * reply can be a function of the conversation it's sent, to answer from what the tools returned.
 * `steps` keeps what each step sent.
 */
export function scriptModel(replies: (Scripted | ((messages: CopilotMessage[]) => Scripted))[]) {
  const steps: Step[] = [];
  const answer = ({ body }: FakeRequest) => {
    const step = body as Step;
    steps.push(step);
    const next = replies[steps.length - 1] ?? { content: "The script has no more replies." };
    const scripted = typeof next === "function" ? next(step.messages) : next;
    if ("__status" in scripted) return scripted;
    return {
      message: {
        content: scripted.content ?? null,
        tool_calls: (scripted.calls ?? []).map((call, i) => ({
          id: `call_${steps.length}_${i}`,
          type: "function",
          function: {
            name: call.name,
            arguments: typeof call.args === "string" ? call.args : JSON.stringify(call.args),
          },
        })),
      },
    };
  };
  return {
    replies: {
      "GET /copilot": { available: true, model: "openrouter/free" },
      "POST /copilot/step": answer,
    },
    steps,
  };
}

/** The tool messages a step sent, as [tool_call_id, parsed content]. */
export function toolMessages(step: Step): [string, unknown][] {
  return step.messages.flatMap((m) =>
    m.role === "tool" ? [[m.tool_call_id, JSON.parse(m.content)] as [string, unknown]] : [],
  );
}
