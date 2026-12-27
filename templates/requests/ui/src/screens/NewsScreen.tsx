import { api } from "../api";
import { usePolled } from "../hooks";
import { Lines } from "../parts/Lines";
import { Loading } from "../parts/Loading";
import { Problem } from "../parts/Problem";
import { dayOf } from "../view";

export function NewsScreen({ explain }: { explain: (error: unknown) => string }) {
  const { value: news, problem } = usePolled(api.news, explain);
  return (
    <div className="column news">
      <div className="intro">
        <h1>News</h1>
        <p>Changes to MS that came from your requests and are live.</p>
      </div>
      <Problem text={problem} />
      {!news && !problem && <Loading />}
      {news?.length === 0 && <p className="empty">No change is live yet. The first one shows up here.</p>}
      {news?.map(({ id, title, goal, changes, howToCheck, releasedAt }) => (
        <article key={id}>
          <time dateTime={releasedAt}>{dayOf(releasedAt)}</time>
          <div>
            <h2>{title}</h2>
            {goal && <p className="goal">{goal}</p>}
            <Lines title="What changed" lines={changes} />
            <Lines title="Where to look" lines={howToCheck} />
          </div>
        </article>
      ))}
    </div>
  );
}
