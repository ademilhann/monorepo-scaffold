const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
const CODES = { bold: [1, 22], dim: [2, 22], red: [31, 39], green: [32, 39], yellow: [33, 39], blue: [34, 39], cyan: [36, 39] };
const EMPTY_PART = "░";
const FULL_PART = "█";

export const isColoured = (stream, env = process.env) => Boolean(stream.isTTY) && !env.NO_COLOR && env.TERM !== "dumb";

export const paintWith = (isOn) =>
  Object.fromEntries(
    Object.entries(CODES).map(([name, [on, off]]) => [name, (text) => (isOn ? `\x1b[${on}m${text}\x1b[${off}m` : String(text))]),
  );

export const lengthOf = (text) => [...text.replace(ANSI, "")].length;

export const fit = (text, width) => {
  const letters = [...text];
  if (letters.length <= width) return text;
  return width < 1 ? "" : `${letters.slice(0, width - 1).join("")}…`;
};

export const padded = (text, width) => `${text}${" ".repeat(Math.max(0, width - lengthOf(text)))}`;

export const wrapped = (text, width) =>
  text.split("\n").flatMap((paragraph) =>
    paragraph.split(" ").reduce(
      (lines, word) => {
        const last = lines.at(-1);
        if (last && lengthOf(`${last} ${word}`) > width) return [...lines, word];
        return [...lines.slice(0, -1), last ? `${last} ${word}` : word];
      },
      [""],
    ),
  );

export const progressBar = (done, total, width, paint) => {
  const filled = total === 0 ? 0 : Math.round((done / total) * width);
  return `${paint.green(FULL_PART.repeat(filled))}${paint.dim(EMPTY_PART.repeat(width - filled))}`;
};

export const boxed = (lines, width, paint) => {
  const inner = width - 4;
  const edge = (left, right) => paint.dim(`${left}${"─".repeat(width - 2)}${right}`);
  return [edge("╭", "╮"), ...lines.map((line) => `${paint.dim("│")} ${padded(line, inner)} ${paint.dim("│")}`), edge("╰", "╯")];
};
