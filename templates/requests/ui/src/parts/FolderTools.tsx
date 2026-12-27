import { useState } from "react";
import type { Folder } from "@/model";
import { NameForm } from "@/parts/NameForm";

interface Props {
  folder: Folder;
  busy: boolean;
  onRename: (name: string) => Promise<boolean>;
  onRemove: () => void;
}

export function FolderTools({ folder, busy, onRename, onRemove }: Props) {
  const [step, setStep] = useState<"idle" | "naming" | "removing">("idle");
  const leave = () => setStep("idle");
  switch (step) {
    case "naming":
      return <NameForm label="New name of the folder" button="Save" initial={folder.name} busy={busy} onSave={onRename} onLeave={leave} />;
    case "removing":
      return (
        <div className="confirm" role="group" aria-label="Delete the folder">
          <span>The folder goes, the requests in it stay.</span>
          <button type="button" className="danger" disabled={busy} onClick={onRemove}>
            Yes, delete it
          </button>
          <button type="button" className="quiet" onClick={leave}>
            Cancel
          </button>
        </div>
      );
    default:
      return (
        <div className="folder-tools">
          <button type="button" className="quiet" onClick={() => setStep("naming")}>
            Rename
          </button>
          <button type="button" className="quiet" onClick={() => setStep("removing")}>
            Delete the folder
          </button>
        </div>
      );
  }
}
