import type { Station } from "../view";

export function Path({ stations }: { stations: Station[] }) {
  return (
    <ol className="path" aria-label="The way of the request">
      {stations.map((station) => (
        <li key={station.label} className={station.state} aria-current={station.state === "here" ? "step" : undefined}>
          <span>{station.label}</span>
        </li>
      ))}
    </ol>
  );
}
