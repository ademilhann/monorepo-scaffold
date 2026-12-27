import { useEffect, useState } from "react";
import { isPostponed, postpone, type PushState, pushState, turnOn } from "@/push";
import { useTask } from "@/hooks";
import { InstallSteps } from "@/parts/InstallSteps";
import { Problem } from "@/parts/Problem";

export function NoticeOffer({ login, explain }: { login: string; explain: (error: unknown) => string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [hidden, setHidden] = useState(isPostponed);
  const task = useTask(explain);
  useEffect(() => {
    void pushState().then(setState);
  }, []);
  if (hidden || (state !== "off" && state !== "install")) {
    return null;
  }
  const leave = () => {
    postpone();
    setHidden(true);
  };
  return (
    <section className="offer" aria-label="Notifications">
      <strong>Bitince haber verelim mi?</strong>
      {state === "install" ? <InstallSteps /> : <p>We send a short notification to this device when it is your turn. Never at night.</p>}
      <div className="choices">
        {state === "off" && (
          <button type="button" className="primary" disabled={task.busy} onClick={() => void task.run(async () => setState(await turnOn(login)))}>
            Haber ver
          </button>
        )}
        <button type="button" onClick={leave}>
          {state === "install" ? "Got it" : "Not now"}
        </button>
      </div>
      <Problem text={task.problem} />
    </section>
  );
}
