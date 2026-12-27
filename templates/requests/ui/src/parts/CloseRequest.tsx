import { useState } from "react";

export function CloseRequest({ busy, onClose }: { busy: boolean; onClose: () => void }) {
  const [asked, setAsked] = useState(false);
  if (!asked) {
    return (
      <button type="button" className="quiet" onClick={() => setAsked(true)}>
        Close the request
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label="Close the request">
      <span>A closed request cannot be opened again.</span>
      <button type="button" className="danger" disabled={busy} onClick={onClose}>
        Yes, close it
      </button>
      <button type="button" className="quiet" onClick={() => setAsked(false)}>
        Cancel
      </button>
    </div>
  );
}
