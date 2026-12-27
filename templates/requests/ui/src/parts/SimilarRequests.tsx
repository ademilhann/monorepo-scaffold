import type { Card, News } from "@/model";
import { similarTo } from "@/view";
import { Link } from "@/parts/Link";

export function SimilarRequests({ text, cards, news }: { text: string; cards: Card[]; news: News[] }) {
  const similar = similarTo(text, cards, news);
  return similar.length > 0 ? (
    <section className="similar" aria-live="polite" aria-label="Similar requests">
      <strong>{similar.length > 1 ? "These requests look" : "This request looks"} alike</strong>
      <ul>
        {similar.map(({ id, title, path, state }) => (
          <li key={id}>
            <Link to={path}>{title}</Link> <small>{state}</small>
          </li>
        ))}
      </ul>
    </section>
  ) : null;
}
