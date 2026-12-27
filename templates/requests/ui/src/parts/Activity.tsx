import { useState } from "react";
import type { Step } from "../model";
import { clockOf, joinedSteps, stepText } from "../view";

const LATEST = 6;

export function Activity({ steps, note, ended }: { steps: Step[]; note: string | null; ended?: boolean }) {
  const [all, setAll] = useState(false);
  const joined = joinedSteps(steps);
  const shown = all ? joined : joined.slice(-LATEST);
  const hidden = joined.length - shown.length;
  return (
    <section className="activity" aria-live="off" aria-label="Build steps">
      {(hidden > 0 || all) && (
        <button type="button" className="quiet" onClick={() => setAll(!all)}>
          {all ? "Only the last steps" : `Show ${hidden} earlier steps`}
        </button>
      )}
      <ol>
        {shown.map((step) => (
          <li key={step.id} className={step.kind} aria-current={!ended && step === joined.at(-1) ? "step" : undefined}>
            <span>{stepText(step)}</span>
            <time dateTime={step.at}>{clockOf(step.at)}</time>
            {step.detail && (step.kind === "note" ? <p>{step.detail}</p> : <code>{step.detail}</code>)}
          </li>
        ))}
      </ol>
      {note && <small>{note}</small>}
    </section>
  );
}
