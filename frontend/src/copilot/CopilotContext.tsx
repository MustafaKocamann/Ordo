// Whether the Copilot panel is open, and its conversation. Held in the signed-in layout, above the
// pages, so both stay as the person moves between pages, and go on a refresh or signing out.
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { useConversation, type Conversation } from "./useConversation";

type Copilot = {
  open: boolean;
  toggle: () => void;
  /** Closes the panel and gives focus back to the Copilot button. */
  close: () => void;
  button: RefObject<HTMLButtonElement | null>;
  conversation: Conversation;
};

const CopilotContext = createContext<Copilot | null>(null);

export function CopilotProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const conversation = useConversation();
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <CopilotContext.Provider
      value={{ open, toggle: () => setOpen((o) => !o), close, button, conversation }}
    >
      {children}
    </CopilotContext.Provider>
  );
}

export function useCopilot(): Copilot {
  const copilot = useContext(CopilotContext);
  if (!copilot) throw new Error("useCopilot needs a CopilotProvider above it");
  return copilot;
}
