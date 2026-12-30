import type { ReactNode } from "react";

export function Door({ children }: { children: ReactNode }) {
  return (
    <main className="door">
      <div className="welcome">
        <p className="brand">
          <img src="/icon.svg" alt="" width="36" height="36" />
          SF Requests
        </p>
        <p className="promise">Write what should change, see it finished, then approve it.</p>
      </div>
      <div className="entry">{children}</div>
    </main>
  );
}
