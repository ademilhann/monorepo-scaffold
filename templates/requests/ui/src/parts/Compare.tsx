import { type CSSProperties, useState } from "react";

const HALF = 50;

export function Compare({ before, after, caption }: { before: string; after: string; caption: string }) {
  const [place, setPlace] = useState(HALF);
  return (
    <div className="compare" style={{ "--place": `${place}%` } as CSSProperties}>
      <img src={after} alt={caption} />
      <img className="before" src={before} alt={`${caption}, before the change`} />
      <span className="tag old">Before</span>
      <span className="tag new">After</span>
      <i aria-hidden="true" />
      <input
        type="range"
        min={0}
        max={100}
        value={place}
        aria-label="Compare before and after"
        onChange={(event) => setPlace(Number(event.target.value))}
      />
    </div>
  );
}
