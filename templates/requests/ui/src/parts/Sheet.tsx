import type { ReactNode } from "react";

interface Props {
  label: string;
  title: string;
  folded: boolean;
  time?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

export function Sheet({ label, title, folded, time, actions, children }: Props) {
  if (folded) {
    return (
      <details className="turn folded">
        <summary>
          <strong>{label}</strong> <span>{title}</span>
        </summary>
        <div className="sheet">{children}</div>
      </details>
    );
  }
  return (
    <article className="turn sheet">
      <div className="headline">
        <h2>{title}</h2>
        {time}
      </div>
      {children}
      {actions && <footer>{actions}</footer>}
    </article>
  );
}
