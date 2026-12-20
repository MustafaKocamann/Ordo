// Copilot's two endpoints. The conversation lives in the browser; each step sends it whole.
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { Lang } from "../i18n";

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

/** A message as the model sees it. The backend adds the system prompt itself. */
export type CopilotMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type StepReply = { message: { content: string | null; tool_calls: ToolCall[] } };

export type CopilotStatus = { available: boolean; model: string | null };

export const useCopilotStatus = () =>
  useQuery({
    queryKey: ["copilot"],
    queryFn: () => api.get<CopilotStatus>("/copilot"),
    staleTime: Infinity,
  });

export function sendStep(messages: CopilotMessage[], language: Lang) {
  return api.post<StepReply>("/copilot/step", { messages, language });
}
