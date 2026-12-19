// Whether the Copilot panel is open, and its conversation. Held in the signed-in layout, above the
// pages, so both stay as the person moves between pages, and go on a refresh or signing out.
import { createContext, useContext, useState, type ReactNode } from "react";
import { useConversation, type Conversation } from "./useConversation";

type Copilot = { open: boolean; setOpen: (open: boolean) => void; conversation: Conversation };

const CopilotContext = createContext<Copilot | null>(null);

export function CopilotProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const conversation = useConversation();
  return (
    <CopilotContext.Provider value={{ open, setOpen, conversation }}>
      {children}
    </CopilotContext.Provider>
  );
}

export function useCopilot(): Copilot {
  const copilot = useContext(CopilotContext);
  if (!copilot) throw new Error("useCopilot needs a CopilotProvider above it");
  return copilot;
}
