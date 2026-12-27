import type { Bar } from "../view";

export function Bars({ bars, label, empty }: { bars: Bar[]; label: string; empty: string }) {
  return bars.length > 0 ? (
    <ul className="bars" aria-label={label}>
      {bars.map((bar) => (
        <li key={bar.label} className={bar.isLongest ? "longest" : undefined}>
          <span>{bar.label}</span>
          <strong>{bar.value}</strong>
          <i aria-hidden="true">
            <b style={{ width: `${bar.share}%` }} />
          </i>
        </li>
      ))}
    </ul>
  ) : (
    <p className="empty">{empty}</p>
  );
}
