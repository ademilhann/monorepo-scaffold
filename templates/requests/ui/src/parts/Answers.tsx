import type { Question } from "@/model";
import { LET_AGENT_DECIDE } from "@/view";
import { ForwardIcon } from "@/parts/Icons";

interface Props {
  question: Question;
  busy: boolean;
  onAnswer: (text: string) => void;
}

export function Answers({ question, busy, onAnswer }: Props) {
  return (
    <div className="answers">
      {question.options.map((option, index) => (
        <button type="button" key={option.label} disabled={busy} onClick={() => onAnswer(option.label)}>
          <strong>
            {option.label}
            {index === question.recommended && <em>Our suggestion</em>}
          </strong>
          {option.detail && <span>{option.detail}</span>}
          <ForwardIcon />
        </button>
      ))}
      <button type="button" className="undecided" disabled={busy} onClick={() => onAnswer(LET_AGENT_DECIDE)}>
        {LET_AGENT_DECIDE}
      </button>
    </div>
  );
}
