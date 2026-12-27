import type { Conversation } from "./useConversation";

type Props = { readonly conversation: Conversation };

export const Chat = ({ conversation: { messages, isBusy, problem, send } }: Props) => (
  <main aria-busy={isBusy}>
    <h1>MS AI</h1>
    <ol aria-live="polite">
      {messages.map(({ role, text }, index) => (
        <li key={index} data-role={role}>
          {text}
        </li>
      ))}
    </ol>
    {problem && <p role="alert">{problem}</p>}
    <form
      action={async (form) => {
        await send(String(form.get("text")));
      }}
    >
      <label>
        Message <input name="text" required disabled={isBusy} autoComplete="off" />
      </label>
      <button disabled={isBusy}>Send</button>
    </form>
  </main>
);
