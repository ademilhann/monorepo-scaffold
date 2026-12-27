import { type DragEvent, useState } from "react";
import type { Card, Folder, Place } from "@/model";
import { cardsOn, isSameShelf, pathOf, placeOn, type Shelf, shelvesOf, waitsForMe } from "@/view";
import { Link } from "@/parts/Link";
import { NameForm } from "@/parts/NameForm";

interface Props {
  shelf: Shelf;
  folders: Folder[];
  cards: Card[];
  dragged: Card | null;
  busy: boolean;
  onDrop: (card: Card, place: Place) => void;
  onAdd: (name: string) => Promise<boolean>;
}

export function Shelves({ shelf, folders, cards, dragged, busy, onDrop, onAdd }: Props) {
  const [over, setOver] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const allowDrop = (event: DragEvent, path: string) => {
    if (dragged) {
      event.preventDefault();
      setOver(path);
    }
  };
  const drop = (event: DragEvent, target: Shelf) => {
    event.preventDefault();
    setOver(null);
    if (dragged) {
      onDrop(dragged, placeOn(target, dragged));
    }
  };
  return (
    <nav className={dragged ? "shelves waiting" : "shelves"} aria-label="Folders">
      <ul>
        {shelvesOf(folders).map(({ shelf: one, name }) => {
          const path = pathOf(one);
          return (
            <li
              key={path}
              className={dragged && over === path ? "over" : undefined}
              onDragOver={(event) => allowDrop(event, path)}
              onDragLeave={() => setOver(null)}
              onDrop={(event) => drop(event, one)}
            >
              <Link to={path} current={isSameShelf(one, shelf)}>
                {name}
                <span className="count">{cardsOn(one, cards).length}</span>
                {one.kind !== "all" && cardsOn(one, cards).some(waitsForMe) && (
                  <span className="awaits">{cardsOn(one, cards).filter(waitsForMe).length} bekliyor</span>
                )}
              </Link>
            </li>
          );
        })}
        {!naming && (
          <li>
            <button type="button" onClick={() => setNaming(true)}>
              New folder
            </button>
          </li>
        )}
      </ul>
      {naming && <NameForm label="Name of the folder" button="Create" busy={busy} onSave={onAdd} onLeave={() => setNaming(false)} />}
    </nav>
  );
}
