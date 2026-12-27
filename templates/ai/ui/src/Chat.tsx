import "@/chat.css";
import type { Conversation } from "@/useConversation";

type Props = { readonly conversation: Conversation };

export const Chat = ({ conversation: { messages, isBusy, problem, send } }: Props) => (
  <main className="chat" aria-busy={isBusy}>
    <header>
      <span className="world" aria-hidden="true" />
      <h1>MS AI</h1>
    </header>
    <ol aria-live="polite">
      {messages.map(({ role, text }, index) => (
        <li key={index} data-role={role}>
          {text}
        </li>
      ))}
    </ol>
    <div>
      {isBusy && <p className="waiting">Writing an answer…</p>}
      {problem && <p role="alert">{problem}</p>}
    </div>
    <form
      action={async (form) => {
        await send(String(form.get("text")));
      }}
    >
      <label>
        <span>Message</span>
        <input name="text" placeholder="Write a message" required disabled={isBusy} autoComplete="off" />
      </label>
      <button disabled={isBusy}>Send</button>
    </form>
  </main>
);
