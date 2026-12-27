import type { MouseEvent, ReactNode } from "react";
import { goTo } from "../hooks";

interface Props {
  to: string;
  className?: string;
  current?: boolean;
  label?: string;
  children: ReactNode;
}

export function Link({ to, className, current, label, children }: Props) {
  const follow = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    goTo(to);
  };
  return (
    <a href={to} className={className} aria-label={label} aria-current={current ? "page" : undefined} onClick={follow}>
      {children}
    </a>
  );
}
