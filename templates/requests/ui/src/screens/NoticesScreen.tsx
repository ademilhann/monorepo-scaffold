import { useEffect, useState } from "react";
import { api } from "../api";
import { usePolled, useTask } from "../hooks";
import type { NoticeChoice, User } from "../model";
import { InstallSteps } from "../parts/InstallSteps";
import { Problem } from "../parts/Problem";
import { type PushState, pushState, turnOff, turnOn } from "../push";
import { NOTICE_TEXT } from "../view";

const STATE_TEXT: Record<PushState, string> = {
  on: "This device gets notifications.",
  off: "This device gets no notifications.",
  install: "",
  blocked: "Notifications are blocked on this device. Allow them in the site settings of the browser and reload the page.",
  unsupported: "This browser shows no notifications. Try your phone or a current browser.",
};

export function NoticesScreen({ user, explain }: { user: User; explain: (error: unknown) => string }) {
  const { value: settings, problem, replace } = usePolled(api.notices, explain);
  const [state, setState] = useState<PushState | null>(null);
  const task = useTask(explain);
  useEffect(() => {
    void pushState().then(setState);
  }, []);
  const change = (step: (login: string) => Promise<PushState>) => () => void task.run(async () => setState(await step(user.login)));
  const choose = async (choice: NoticeChoice) => {
    if (!settings) {
      return;
    }
    replace({ ...settings, choices: settings.choices.map((one) => (one.kind === choice.kind ? choice : one)) });
    if (!(await task.run(() => api.chooseNotice(choice)))) {
      replace(settings);
    }
  };
  return (
    <div className="column notices">
      <div className="intro">
        <h1>Notifications</h1>
        <p>We tell you when it is your turn. Nothing is sent between 22:00 and 08:00; it waits until the morning.</p>
      </div>
      <section className="sheet">
        {state === "install" ? <InstallSteps /> : <p>{state && STATE_TEXT[state]}</p>}
        {state === "off" && (
          <button type="button" className="primary" disabled={task.busy} onClick={change(turnOn)}>
            Turn on for this device
          </button>
        )}
        {state === "on" && (
          <button type="button" disabled={task.busy} onClick={change(turnOff)}>
            Turn off on this device
          </button>
        )}
      </section>
      <Problem text={task.problem ?? problem} />
      {settings && (
        <section className="group">
          <h2>When to tell you</h2>
          <ul className="switches">
            {settings.choices.map(({ kind, on }) => (
              <li key={kind}>
                <label>
                  {NOTICE_TEXT[kind]}
                  <input type="checkbox" role="switch" checked={on} disabled={task.busy} onChange={() => void choose({ kind, on: !on })} />
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
