import { type PointerEvent, type SubmitEvent, useEffect, useRef, useState, type WheelEvent } from "react";
import type { Mark } from "@/view";
import { between, distance, moved, WHOLE_PICTURE, zoomed } from "@/zoom";
import { BackIcon, CloseIcon, ForwardIcon } from "@/parts/Icons";
import { Problem } from "@/parts/Problem";

export interface Sheet {
  url: string;
  caption: string;
  before?: string;
}

interface Props {
  pictures: Sheet[];
  first: number;
  busy: boolean;
  onMark?: (picture: Sheet, mark: Mark, text: string) => Promise<boolean>;
  onClose: () => void;
}

const TAP_ZOOM = 2.5;
const WHEEL_SPEED = 0.002;

export function Viewer({ pictures, first, busy, onMark, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const [index, setIndex] = useState(first);
  const [sight, setSight] = useState(WHOLE_PICTURE);
  const [old, setOld] = useState(false);
  const [marking, setMarking] = useState(false);
  const [mark, setMark] = useState<Mark | null>(null);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const picture = pictures[index];

  useEffect(() => {
    const dialog = box.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  if (!picture) {
    return null;
  }

  const show = (next: number) => {
    setIndex(next);
    setSight(WHOLE_PICTURE);
    setOld(false);
    setMark(null);
  };
  const fromCentre = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    const area = stage.current?.getBoundingClientRect() ?? new DOMRect();
    return { x: clientX - area.left - area.width / 2, y: clientY - area.top - area.height / 2 };
  };
  const press = (event: PointerEvent) => {
    if (!marking) {
      event.currentTarget.setPointerCapture(event.pointerId);
      fingers.current.set(event.pointerId, fromCentre(event));
    }
  };
  const drag = (event: PointerEvent) => {
    const before = fingers.current.get(event.pointerId);
    if (!before) {
      return;
    }
    const now = fromCentre(event);
    const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
    fingers.current.set(event.pointerId, now);
    if (other) {
      setSight((current) => zoomed(current, distance(now, other) / Math.max(1, distance(before, other)), between(now, other)));
    } else {
      const area = stage.current?.getBoundingClientRect() ?? new DOMRect();
      setSight((current) => moved(current, { x: now.x - before.x, y: now.y - before.y }, { x: area.width, y: area.height }));
    }
  };
  const release = (event: PointerEvent) => fingers.current.delete(event.pointerId);
  const turnWheel = (event: WheelEvent) => {
    const around = fromCentre(event);
    setSight((current) => zoomed(current, Math.exp(-event.deltaY * WHEEL_SPEED), around));
  };
  const place = (event: { clientX: number; clientY: number }) => {
    const area = image.current?.getBoundingClientRect();
    if (!marking || !area) {
      return;
    }
    const x = (event.clientX - area.left) / area.width;
    const y = (event.clientY - area.top) / area.height;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) {
      setMark({ x, y });
    }
  };
  const leaveMarking = () => {
    setMarking(false);
    setMark(null);
  };
  const send = async (event: SubmitEvent) => {
    event.preventDefault();
    if (!mark || !onMark) {
      return;
    }
    setProblem(null);
    if (await onMark(picture, mark, text)) {
      onClose();
    } else {
      setProblem("Your mark could not be sent. Please try again.");
    }
  };

  return (
    <dialog ref={box} className="viewer" aria-label={picture.caption} onClose={onClose}>
      <header>
        <p>{picture.caption}</p>
        <button type="button" className="quiet" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      <div
        ref={stage}
        className={marking ? "stage marking" : "stage"}
        onPointerDown={press}
        onPointerMove={drag}
        onPointerUp={release}
        onPointerCancel={release}
        onWheel={turnWheel}
        onClick={place}
        onDoubleClick={(event) => !marking && setSight(sight.scale > 1 ? WHOLE_PICTURE : zoomed(sight, TAP_ZOOM, fromCentre(event)))}
      >
        <div className="frame" style={{ transform: `translate(${sight.x}px, ${sight.y}px) scale(${sight.scale})` }}>
          <img ref={image} src={old && picture.before ? picture.before : picture.url} alt={picture.caption} draggable={false} />
          {mark && <i className="mark" style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%`, scale: 1 / sight.scale }} />}
        </div>
      </div>
      <footer>
        {marking ? (
          <form onSubmit={(event) => void send(event)}>
            <p>{mark ? "Write what you want for this place." : "Tap a place on the picture."}</p>
            {mark && (
              <input
                aria-label="Your wish for the marked place"
                placeholder="For example: move this to the right"
                value={text}
                autoFocus
                required
                onChange={(event) => setText(event.target.value)}
              />
            )}
            <div className="choices">
              {mark && (
                <button type="submit" className="primary" disabled={busy || text.trim() === ""}>
                  Mark and send
                </button>
              )}
              <button type="button" onClick={leaveMarking}>
                Cancel
              </button>
            </div>
            <Problem text={problem} />
          </form>
        ) : (
          <div className="choices">
            {pictures.length > 1 && (
              <>
                <button type="button" aria-label="Previous picture" disabled={index === 0} onClick={() => show(index - 1)}>
                  <BackIcon />
                </button>
                <button type="button" aria-label="Next picture" disabled={index === pictures.length - 1} onClick={() => show(index + 1)}>
                  <ForwardIcon />
                </button>
              </>
            )}
            {picture.before && (
              <button type="button" aria-pressed={old} onClick={() => setOld(!old)}>
                {old ? "Show after" : "Show before"}
              </button>
            )}
            {onMark && !old && (
              <button type="button" onClick={() => setMarking(true)}>
                Mark a place
              </button>
            )}
          </div>
        )}
      </footer>
    </dialog>
  );
}
