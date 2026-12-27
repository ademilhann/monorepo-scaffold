import { api } from "../api";
import { usePolled } from "../hooks";
import type { Figure } from "../view";
import { Bars } from "../parts/Bars";
import { Problem } from "../parts/Problem";
import { dollars, figuresOf, monthBars, peopleBars, spentShare, stageBars, statusCounts } from "../view";

function Figures({ figures }: { figures: Figure[] }) {
  return (
    <dl className="figures">
      {figures.map((figure) => (
        <div key={figure.label}>
          <dt>{figure.label}</dt>
          <dd>{figure.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function MetricsScreen({ explain }: { explain: (error: unknown) => string }) {
  const { value: metrics, problem } = usePolled(api.metrics, explain);
  return (
    <div className="column metrics">
      <h1>Metrics</h1>
      <Problem text={problem} />
      {metrics && (
        <>
          <section className="group month">
            <h2>Spent this month</h2>
            <p className="spent">
              {dollars(metrics.monthCents)} <small>of {dollars(metrics.monthLimitCents)}</small>
            </p>
            <meter min={0} max={100} value={spentShare(metrics)} aria-label="Used part of the monthly limit" />
          </section>
          <section className="group">
            <h2>How a request goes</h2>
            <Figures figures={figuresOf(metrics)} />
            <small>The numbers are medians.</small>
          </section>
          <section className="group">
            <h2>How long each step takes</h2>
            <Bars bars={stageBars(metrics)} label="Duration of the steps" empty="Shows up once the first request has passed a step." />
            <small>The longest step stands out.</small>
          </section>
          <section className="group">
            <h2>Spending by month</h2>
            <Bars bars={monthBars(metrics)} label="Monthly spending" empty="Nothing spent yet." />
          </section>
          <section className="group">
            <h2>By person this month</h2>
            <Bars bars={peopleBars(metrics)} label="Spending by person" empty="No requests this month." />
          </section>
          <section className="group">
            <h2>Where the requests are</h2>
            <Figures figures={statusCounts(metrics)} />
          </section>
        </>
      )}
    </div>
  );
}
