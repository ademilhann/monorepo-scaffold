import type { Card } from "@/model";
import { dayOf, stationsOf, statusText, toneOf } from "@/view";
import { Link } from "@/parts/Link";

export function RequestRow({ card, showOwner }: { card: Card; showOwner: boolean }) {
  return (
    <Link to={`/requests/${card.id}`} className={`row ${toneOf(card)}`}>
      <strong>{card.title}</strong>
      <span className="state">{statusText(card)}</span>
      <small>
        {dayOf(card.createdAt)}
        {showOwner && `, ${card.owner}`}
      </small>
      <span className="steps" aria-hidden="true">
        {stationsOf(card.status, card.endedIn)?.map((station) => <i key={station.label} className={station.state} />)}
      </span>
    </Link>
  );
}
