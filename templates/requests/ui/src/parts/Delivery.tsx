import type { Outcome, Page, Verdict } from "@/model";
import { Lines } from "@/parts/Lines";

interface Props {
  page: Page;
  outcome: Outcome | null;
  busy: boolean;
  onJudge: (verdict: Verdict) => void;
}

const THANKS: Record<Verdict, string> = {
  worked: "Thank you. Glad it helps.",
  failed: "Thank you. Let's finish what is missing with a new request below.",
};

export function Delivery({ page, outcome, busy, onJudge }: Props) {
  return (
    <article className="turn sheet delivery">
      <p className="ribbon">Live</p>
      <h2>{page.title}</h2>
      <Lines title="What changed" lines={outcome?.summary ?? null} />
      <Lines title="Where to look" lines={outcome?.how_to_check ?? null} />
      {page.verdict ? (
        page.mine && <p className="goal">{THANKS[page.verdict]}</p>
      ) : (
        page.mine && (
          <footer>
            <h3>Did it help?</h3>
            <div className="choices">
              <button type="button" disabled={busy} onClick={() => onJudge("worked")}>
                Yes, it helped
              </button>
              <button type="button" disabled={busy} onClick={() => onJudge("failed")}>
                Not what I expected
              </button>
            </div>
          </footer>
        )
      )}
    </article>
  );
}
