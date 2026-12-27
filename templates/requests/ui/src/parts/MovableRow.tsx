import { type DragEvent, useState } from "react";
import type { Card, Folder, Place } from "@/model";
import { movesOf } from "@/view";
import { MoreIcon } from "@/parts/Icons";
import { RequestRow } from "@/parts/RequestRow";

interface Props {
  card: Card;
  folders: Folder[];
  showOwner: boolean;
  busy: boolean;
  onMove: (card: Card, place: Place) => void;
  onDrag: (card: Card | null) => void;
}

export function MovableRow({ card, folders, showOwner, busy, onMove, onDrag }: Props) {
  const [open, setOpen] = useState(false);
  const start = (event: DragEvent) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", card.title);
    onDrag(card);
  };
  return (
    <li className="movable" draggable onDragStart={start} onDragEnd={() => onDrag(null)}>
      <RequestRow card={card} showOwner={showOwner} />
      <button type="button" className="quiet more" aria-label={`Move: ${card.title}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreIcon />
      </button>
      {open && (
        <div className="moves">
          {folders.length > 0 && <small>Move to a folder</small>}
          {movesOf(card, folders).map(({ label, place }) => (
            <button
              key={label}
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onMove(card, place);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
