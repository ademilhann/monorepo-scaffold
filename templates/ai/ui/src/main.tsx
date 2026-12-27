import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Chat } from "./Chat";
import { useConversation } from "./useConversation";

const CONVERSATION_KEY = "conversation";

const currentConversation = (): string => {
  const known = sessionStorage.getItem(CONVERSATION_KEY) ?? crypto.randomUUID();
  sessionStorage.setItem(CONVERSATION_KEY, known);
  return known;
};

const conversationId = currentConversation();

const App = () => <Chat conversation={useConversation(conversationId)} />;

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no root element");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
