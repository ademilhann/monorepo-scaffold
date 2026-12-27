export type Message = { readonly role: "user" | "assistant"; readonly text: string };

const messagesOf = (conversation: string): string => `/api/v1/conversations/${encodeURIComponent(conversation)}/messages`;

const read = async <Body>(response: Response): Promise<Body> => {
  if (!response.ok) throw new Error(`the server answered ${response.status}`);
  return (await response.json()) as Body;
};

export const loadMessages = async (conversation: string): Promise<Message[]> =>
  read(await fetch(messagesOf(conversation)));

export const sendMessage = async (conversation: string, text: string): Promise<Message> =>
  read(
    await fetch(messagesOf(conversation), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }),
  );
