import type { RefObject } from "react";
import { useOutOfSight } from "@/hooks";
import { UpIcon } from "@/parts/Icons";

const goUp = () => {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
};

export function ToTop({ heading }: { heading: RefObject<HTMLElement | null> }) {
  return useOutOfSight(heading) ? (
    <button type="button" className="quiet to-top" aria-live="off" onClick={goUp}>
      <UpIcon />
      Back to the top
    </button>
  ) : null;
}
