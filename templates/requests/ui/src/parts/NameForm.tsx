import { type SubmitEvent, useState } from "react";

interface Props {
  label: string;
  button: string;
  initial?: string;
  busy: boolean;
  onSave: (name: string) => Promise<boolean>;
  onLeave: () => void;
}

export function NameForm({ label, button, initial = "", busy, onSave, onLeave }: Props) {
  const [name, setName] = useState(initial);
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    if (await onSave(name)) {
      onLeave();
    }
  };
  return (
    <form className="naming" onSubmit={(event) => void save(event)}>
      <input aria-label={label} placeholder={label} value={name} maxLength={40} autoFocus required onChange={(event) => setName(event.target.value)} />
      <button type="submit" className="primary" disabled={busy || name.trim() === ""}>
        {button}
      </button>
      <button type="button" className="quiet" onClick={onLeave}>
        Cancel
      </button>
    </form>
  );
}
