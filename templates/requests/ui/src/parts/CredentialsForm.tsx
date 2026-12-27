import { type SubmitEvent, useState } from "react";
import { useTask } from "@/hooks";
import { Problem } from "@/parts/Problem";

interface Props {
  button: string;
  hint?: string;
  newPassword?: boolean;
  onSend: (login: string, password: string) => Promise<void>;
}

const readable = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function CredentialsForm({ button, hint, newPassword, onSend }: Props) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const task = useTask(readable);
  const send = (event: SubmitEvent) => {
    event.preventDefault();
    void task.run(() => onSend(login, password));
  };
  return (
    <form className="credentials" onSubmit={send}>
      <label>
        User name
        <input
          name="login"
          placeholder="Your user name"
          autoComplete="username"
          autoCapitalize="none"
          required
          value={login}
          onChange={(event) => setLogin(event.target.value)}
        />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          placeholder="Your password"
          autoComplete={newPassword ? "new-password" : "current-password"}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {hint && <small>{hint}</small>}
      </label>
      <Problem text={task.problem} />
      <button type="submit" className="primary" disabled={task.busy}>
        {button}
      </button>
    </form>
  );
}
