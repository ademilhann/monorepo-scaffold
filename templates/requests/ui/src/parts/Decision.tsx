import { type ReactNode, useState } from "react";

interface Props {
  approve: string;
  busy: boolean;
  note: string | null;
  startsOpen: boolean;
  onApprove: () => void;
  children: ReactNode;
}

export function Decision({ approve, busy, note, startsOpen, onApprove, children }: Props) {
  const [correcting, setCorrecting] = useState(startsOpen);
  return (
    <div className="decision">
      {correcting ? (
        <>
          {children}
          <button type="button" className="quiet" onClick={() => setCorrecting(false)}>
            Back to the approval
          </button>
        </>
      ) : (
        <>
          <div className="choices">
            <button type="button" className="primary" disabled={busy} onClick={onApprove}>
              {approve}
            </button>
            <button type="button" disabled={busy} onClick={() => setCorrecting(true)}>
              Ask for a change
            </button>
          </div>
          {note && <small>{note}</small>}
        </>
      )}
    </div>
  );
}
