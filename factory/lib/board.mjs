import { progressOf } from "./steps.mjs";
import { boxed, fit, lengthOf, padded, progressBar } from "./terminal.mjs";

const BAR = 28;
const TITLE = 30;
const CHROME = 9;
const LEAST_ROWS = 5;
const MARKS = { done: ["green", "✓"], missing: ["red", "✗"], optional: ["yellow", "○"] };

const noteOf = ({ note, blockedBy }) => (blockedBy.length > 0 ? `after "${blockedBy[0].title}"` : note);

const stepLine = (step, isHere, { paint, width }) => {
  const [colour, mark] = MARKS[step.state];
  const title = padded(fit(step.title, TITLE), TITLE);
  const note = fit(noteOf(step), width - TITLE - 9);
  const painted = step.state === "missing" ? paint.red(title) : title;
  return `  ${isHere ? paint.cyan("❯") : " "} ${paint[colour](mark)} ${isHere ? paint.bold(painted) : painted}  ${paint.dim(note)}`;
};

const headerOf = (name, steps, { paint, width }) => {
  const { done, total } = progressOf(steps);
  const left = total - done;
  const summary = left === 0 ? paint.green("everything is set up") : paint.red(`${left} to do`);
  return boxed(
    [`${paint.bold(name)} ${paint.dim("· software factory")}`, `${progressBar(done, total, BAR, paint)}  ${done} of ${total} done · ${summary}`],
    width,
    paint,
  ).map((line) => `  ${line}`);
};

const rowsOf = (steps, at, look) =>
  steps.flatMap((step, index) => [
    ...(index === 0 || steps[index - 1].group !== step.group ? [{ text: "" }, { text: `  ${look.paint.bold(step.group.toUpperCase())}` }] : []),
    { text: stepLine(step, index === at, look), index },
  ]);

const visible = (rows, at, height) => {
  if (rows.length <= height) return rows;
  const here = rows.findIndex(({ index }) => index === at);
  const start = Math.min(Math.max(0, here - Math.floor(height / 2)), rows.length - height);
  return rows.slice(start, start + height);
};

export const boardLines = ({ name, steps, at, height = Infinity, message = "" }, look) => [
  ...headerOf(name, steps, { ...look, width: look.width - 2 }),
  ...visible(rowsOf(steps, at, look), at, Math.max(LEAST_ROWS, height - CHROME)).map(({ text }) => text),
  ...(message ? ["", `  ${message}`] : []),
];

const KEYS = "↑↓ choose   enter set up   c the next red one   r look again   q leave";

export const chooseStep = async (prompt, { name, steps, at, message }) => {
  const { output, paint } = prompt;
  let here = at;
  const draw = () => {
    const lines = boardLines({ name, steps, at: here, height: output.rows || 40, message }, { paint, width: prompt.width() });
    output.write(`\x1b[?25l\x1b[H\x1b[2J${lines.join("\n")}\n\n  ${paint.dim(fit(KEYS, prompt.width() - 2))}`);
  };
  draw();
  output.on("resize", draw);
  try {
    return await prompt.keys(({ name: key, text }) => {
      if (key === "return" || key === "enter") return { value: { action: "run", at: here } };
      if (text === "c" || text === "r" || text === "q") return { value: { action: { c: "next", r: "refresh", q: "leave" }[text], at: here } };
      const move = { up: -1, k: -1, down: 1, j: 1, pageup: -8, pagedown: 8, home: -steps.length, end: steps.length }[key] ?? 0;
      here = Math.min(steps.length - 1, Math.max(0, here + move));
      draw();
      return undefined;
    });
  } finally {
    output.off("resize", draw);
    output.write("\x1b[?25h\n");
  }
};

export const plainLines = (steps) =>
  steps.map((step) => `${MARKS[step.state][1]} ${padded(step.title, Math.max(TITLE, lengthOf(step.title)))}  ${noteOf(step)}`.trimEnd());
