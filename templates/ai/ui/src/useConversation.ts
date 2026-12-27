import { useEffect, useState } from "react";
import { loadMessages, type Message, sendMessage } from "@/conversation";

const GREETING: Message = { role: "assistant", text: "Hello World" };

export type Conversation = {
  readonly messages: readonly Message[];
  readonly isBusy: boolean;
  readonly problem: string;
  readonly send: (text: string) => Promise<void>;
};

export const useConversation = (id: string): Conversation => {
  const [messages, setMessages] = useState<readonly Message[]>([]);
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const attempt = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setProblem("");
    try {
      await work();
    } catch {
      setProblem("The server does not answer. Try again.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void attempt(async () => setMessages(await loadMessages(id)));
  }, [id]);

  const send = (text: string): Promise<void> =>
    attempt(async () => {
      setMessages((known) => [...known, { role: "user", text }]);
      const reply = await sendMessage(id, text);
      setMessages((known) => [...known, reply]);
    });

  return { messages: [GREETING, ...messages], isBusy, problem, send };
};
