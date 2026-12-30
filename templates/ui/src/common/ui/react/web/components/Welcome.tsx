import "@shared/ui/react/web/components/welcome.css";

type Props = {
  readonly title: string;
  readonly isLoading: boolean;
  readonly app: string;
  readonly source: string;
  readonly sky?: "day" | "night";
};

const MERIDIANS = [96, 72, 38];
const PARALLELS = [
  { y: 34, rx: 73 },
  { y: 66, rx: 92 },
  { y: 100, rx: 98 },
];

const Planet = () => (
  <svg className="planet" viewBox="0 0 200 200" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
    <circle className="ocean" cx="100" cy="100" r="100" />
    <g className="grid">
      {MERIDIANS.map((rx) => (
        <ellipse key={rx} cx="100" cy="100" rx={rx} ry="100" />
      ))}
      {PARALLELS.map(({ y, rx }) => (
        <ellipse key={y} cx="100" cy={y} rx={rx} ry={rx / 9} />
      ))}
    </g>
  </svg>
);

export const Welcome = ({ title, isLoading, app, source, sky = "day" }: Props) => (
  <main className="welcome" data-sky={sky} aria-busy={isLoading}>
    <span className="light" aria-hidden="true" />
    <header>
      <h1>{title}</h1>
      <p>{app} is running. Make it yours in</p>
      <code>{source}</code>
    </header>
    <Planet />
  </main>
);
