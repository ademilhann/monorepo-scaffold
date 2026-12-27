import { useState } from "react";
import { api } from "@/api";
import type { Step } from "@/model";
import { durationOf } from "@/view";
import { Activity } from "@/parts/Activity";
import { Loading } from "@/parts/Loading";
import { Problem } from "@/parts/Problem";

interface Props {
  id: number;
  seconds: number;
  halted: boolean;
  explain: (error: unknown) => string;
}

export function BuildHistory({ id, seconds, halted, explain }: Props) {
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const load = () => {
    if (steps === null) {
      api
        .steps(id)
        .then(setSteps)
        .catch((error: unknown) => setProblem(explain(error)));
    }
  };
  return (
    <details className="folded history" onToggle={(event) => event.currentTarget.open && load()}>
      <summary>
        <strong>Build steps</strong>{" "}
        <span>{halted ? `stopped after ${durationOf(seconds)}` : durationOf(seconds)}</span>
      </summary>
      {steps ? steps.length > 0 ? <Activity steps={steps} note={null} ended /> : <p>The steps of this build were not kept.</p> : !problem && <Loading />}
      <Problem text={problem} />
    </details>
  );
}
