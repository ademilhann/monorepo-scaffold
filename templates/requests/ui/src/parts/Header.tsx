import type { User } from "@/model";
import { shelfAt } from "@/view";
import { BellIcon } from "@/parts/Icons";
import { Link } from "@/parts/Link";

const EVERYONE = [
  { path: "/", label: "Requests" },
  { path: "/news", label: "News" },
];
const ADMIN = [
  { path: "/metrics", label: "Metrics" },
  { path: "/users", label: "Users" },
];

export function Header({ user, path, onSignOut }: { user: User; path: string; onSignOut: () => void }) {
  const here = shelfAt(path) ? "/" : path;
  const tabs = user.admin ? [...EVERYONE, ...ADMIN] : EVERYONE;
  return (
    <header className={tabs.some((tab) => tab.path === here) ? "top" : "top inside"}>
      <Link to="/" className="brand">
        <img src="/icon.svg" alt="" width="30" height="30" />
        MS Requests
      </Link>
      <nav aria-label="Pages">
        {tabs.map((tab) => (
          <Link key={tab.path} to={tab.path} current={tab.path === here}>
            {tab.label}
          </Link>
        ))}
      </nav>
      <Link to="/notifications" className="bell" label="Notifications" current={here === "/notifications"}>
        <BellIcon />
      </Link>
      <button type="button" className="quiet" onClick={onSignOut}>
        Sign out
      </button>
    </header>
  );
}
