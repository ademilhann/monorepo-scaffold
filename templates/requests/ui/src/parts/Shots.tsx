import { useState } from "react";
import type { Mark } from "@/view";
import { Compare } from "@/parts/Compare";
import { type Sheet, Viewer } from "@/parts/Viewer";

interface Props {
  pictures: Sheet[];
  small?: boolean;
  busy?: boolean;
  onMark?: (picture: Sheet, mark: Mark, text: string) => Promise<boolean>;
}

export function Shots({ pictures, small, busy = false, onMark }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className={small ? "shots small" : "shots"}>
      {pictures.map((picture, index) => (
        <figure key={picture.url}>
          {picture.before ? (
            <>
              <Compare before={picture.before} after={picture.url} caption={picture.caption} />
              <button type="button" className="quiet" onClick={() => setOpen(index)}>
                {onMark ? "Enlarge or mark a place" : "Enlarge"}
              </button>
            </>
          ) : (
            <button type="button" className="picture" aria-label={`Enlarge: ${picture.caption}`} onClick={() => setOpen(index)}>
              <img src={picture.url} alt={picture.caption} loading="lazy" />
            </button>
          )}
          {!small && <figcaption>{picture.caption}</figcaption>}
        </figure>
      ))}
      {open !== null && <Viewer pictures={pictures} first={open} busy={busy} onMark={onMark} onClose={() => setOpen(null)} />}
    </div>
  );
}
