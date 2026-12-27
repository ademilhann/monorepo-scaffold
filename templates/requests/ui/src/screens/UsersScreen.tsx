import { type SubmitEvent, useState } from "react";
import { api } from "../api";
import { usePolled, useTask } from "../hooks";
import type { User } from "../model";
import { Problem } from "../parts/Problem";

export function UsersScreen({ me, explain }: { me: User; explain: (error: unknown) => string }) {
  const { value: users, problem, replace } = usePolled(api.users, explain);
  const task = useTask(explain);
  const [name, setName] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const invite = (event: SubmitEvent) => {
    event.preventDefault();
    void task.run(async () => {
      setLink((await api.invite(name)).link);
      setCopied(false);
      setName("");
    });
  };
  const copy = (text: string) =>
    task.run(async () => {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    });
  const toggle = (user: User) =>
    task.run(async () => {
      await api.setDisabled(user.id, !user.disabled);
      replace(await api.users());
    });

  return (
    <div className="column">
      <h1>Users</h1>
      <form className="invite" onSubmit={invite}>
        <label>
          Name of the person to invite
          <input value={name} placeholder="For example: Robin Miller" required maxLength={60} onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="submit" className="primary" disabled={task.busy}>
          Create an invitation
        </button>
      </form>
      {link && (
        <div className="sheet link">
          <p>Send this link to the person. It works once and for 7 days.</p>
          <code>{link}</code>
          <button type="button" onClick={() => void copy(link)}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      <Problem text={task.problem ?? problem} />
      <ul className="people">
        {users?.map((user) => (
          <li key={user.id} className={user.disabled ? "disabled" : undefined}>
            <i aria-hidden="true">{user.name.charAt(0)}</i>
            <strong>{user.name}</strong>
            <span>{user.login}</span>
            {user.admin ? (
              <small>Admin</small>
            ) : (
              <button type="button" className="quiet" disabled={task.busy || user.id === me.id} onClick={() => void toggle(user)}>
                {user.disabled ? "Allow sign-in" : "Block sign-in"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
