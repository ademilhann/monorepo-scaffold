import { Prose } from "@/parts/Prose";

export function Lines({ title, lines, warning }: { title: string; lines: string[] | null; warning?: boolean }) {
  return lines && lines.length > 0 ? (
    <section className={warning ? "lines warning" : "lines"}>
      <h3>{title}</h3>
      <ul>
        {lines.map((line) => (
          <li key={line}>
            <Prose text={line} />
          </li>
        ))}
      </ul>
    </section>
  ) : null;
}
