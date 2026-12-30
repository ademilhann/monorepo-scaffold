import { createInterface, emitKeypressEvents } from "node:readline";
import { fit, isColoured, lengthOf, paintWith, wrapped } from "./terminal.mjs";

const WIDEST = 88;
const MASK = "•";
const PASTE_MARKS = /\x1b\[20[01]~/g;
const PRINTABLE = /^[^\x00-\x1f\x7f]+$/;
const YES_NO = [
  { value: true, label: "Yes" },
  { value: false, label: "No" },
];

export class Stopped extends Error {}
export class WentBack extends Error {}

const listed = (text) => text.split(/[\s,]+/).filter(Boolean);
const labelOf = (options, value) => {
  const { short, label } = options.find((option) => option.value === value) ?? {};
  return short ?? label ?? String(value);
};
const shown = (value) => (Array.isArray(value) ? value.join(", ") : String(value)) || "empty";

const createScreen = (output) => {
  const paint = paintWith(isColoured(output));
  const width = () => Math.min(WIDEST, (output.columns || 80) - 2);
  const say = (text = "") => output.write(`${text}\n`);
  const explain = (help) => (help ? wrapped(help, width() - 4).map((line) => `    ${paint.dim(line)}`) : []);
  return {
    paint,
    width,
    say,
    explain,
    tell: (text) => say(wrapped(text, width() - 2).map((line) => (line ? `  ${line}` : "")).join("\n")),
    section: (title) => say(`\n  ${paint.bold(paint.cyan(title))}\n`),
    answered: (question, answer) => say(`  ${paint.green("✓")} ${question}  ${paint.cyan(fit(answer, Math.max(12, width() - lengthOf(question) - 6)))}`),
    done: (text) => say(`  ${paint.green("✓")} ${text}`),
  };
};

const createPiped = (input, output, screen) => {
  const reader = createInterface({ input, output, terminal: false });
  const lines = reader[Symbol.asyncIterator]();
  const { say, explain } = screen;

  const readLine = async (question) => {
    output.write(question);
    const { value, done } = await lines.next();
    if (done) throw new Error("The input ended before the last question.");
    return value.trim();
  };

  const ask = async (question, { fallback = "", check = () => "", help = "" } = {}) => {
    for (const line of explain(help)) say(line);
    for (;;) {
      const answer = (await readLine(`${question}${fallback ? ` [${fallback}]` : ""}: `)) || fallback;
      const problem = check(answer);
      if (!problem) return answer;
      say(`  ${problem}`);
    }
  };

  const pick = async (question, options, chosen, { several, help }) => {
    say(`${question}\n${options.map(({ label }, index) => `  ${index + 1}) ${label}`).join("\n")}`);
    const fallback = chosen.map((value) => options.findIndex((option) => option.value === value) + 1).filter(Boolean).join(",");
    const isValid = (numbers) => numbers.length > 0 && numbers.every((number) => options[number - 1]) && (several || numbers.length === 1);
    const answer = await ask(several ? "Numbers, separated by commas (0 for none)" : "Number", {
      fallback: fallback || (several ? "0" : ""),
      check: (text) => ((several && text === "0") || isValid(listed(text).map(Number)) ? "" : "Type numbers from the list."),
      help,
    });
    return answer === "0" ? [] : [...new Set(listed(answer).map(Number))].map((number) => options[number - 1].value);
  };

  return {
    ask,
    chooseOne: async (question, options, chosen, { help } = {}) => (await pick(question, options, [chosen], { several: false, help }))[0],
    chooseMany: (question, options, chosen = [], { help } = {}) => pick(question, options, chosen, { several: true, help }),
    confirm: async (question, fallback = true, { help } = {}) => {
      const check = (text) => (/^(y|yes|n|no)$/i.test(text) ? "" : "Type y or n.");
      return /^y/i.test(await ask(`${question} (y/n)`, { fallback: fallback ? "y" : "n", check, help }));
    },
    secret: (question, { help } = {}) => ask(question, { help }),
    pause: async () => {},
    close: () => reader.close(),
  };
};

const createKeyboard = (input) => ({
  ignoreKeys: async (work) => {
    let isStopped = false;
    const listen = (text, key = {}) => {
      isStopped ||= Boolean(key.ctrl && key.name === "c");
    };
    emitKeypressEvents(input);
    input.on("keypress", listen);
    input.setRawMode(true);
    input.resume();
    try {
      const result = await work();
      if (isStopped) throw new Stopped();
      return result;
    } finally {
      input.off("keypress", listen);
      input.setRawMode(false);
      input.pause();
    }
  },
  keys: (handle) =>
    new Promise((resolve, reject) => {
      emitKeypressEvents(input);
      const finish = (settle, value) => {
        input.off("keypress", listen);
        input.setRawMode(false);
        input.pause();
        settle(value);
      };
      const listen = (text, key = {}) => {
        if (key.ctrl && key.name === "c") return finish(reject, new Stopped());
        if (key.name === "escape") return finish(reject, new WentBack());
        const result = handle({ text, name: key.name });
        if (result) finish(resolve, result.value);
      };
      input.on("keypress", listen);
      input.setRawMode(true);
      input.resume();
    }),
});

const createInteractive = (input, output, screen) => {
  const { paint, width, say, explain, answered } = screen;
  const { keys, ignoreKeys } = createKeyboard(input);
  const erase = (rows) => rows > 0 && output.write(`\x1b[${rows}A\r\x1b[J`);
  const rowsOf = (text) => Math.max(1, Math.ceil(lengthOf(text) / (output.columns || 80)));

  const readLine = (prefix) =>
    new Promise((resolve, reject) => {
      const reader = createInterface({ input, output, terminal: true });
      const finish = (settle, value) => {
        input.off("keypress", listen);
        reader.close();
        settle(value);
      };
      const listen = (text, key = {}) => key.name === "escape" && finish(reject, new WentBack());
      input.on("keypress", listen);
      reader.on("SIGINT", () => finish(reject, new Stopped()));
      reader.question(prefix, (answer) => finish(resolve, answer.trim()));
    });

  const readMasked = (prefix) => {
    let typed = "";
    output.write(prefix);
    return keys(({ text = "", name }) => {
      if (name === "return" || name === "enter") {
        say();
        return { value: typed.trim() };
      }
      if (name === "backspace" && typed) {
        typed = typed.slice(0, -1);
        if (typed.length < width() - 8) output.write("\b \b");
      } else if (PRINTABLE.test(text.replace(PASTE_MARKS, ""))) {
        typed += text;
        if (typed.length < width() - 8) output.write(MASK);
      }
      return undefined;
    });
  };

  const heading = (question, note, help) => {
    const lines = [`  ${paint.cyan("◆")} ${paint.bold(question)}${note ? `  ${paint.dim(note)}` : ""}`, ...explain(help)];
    for (const line of lines) say(line);
    return lines.reduce((rows, line) => rows + rowsOf(line), 0);
  };

  const inquire = async (question, { fallback = "", check = () => "", help = "", note, read, reveal }) => {
    let rows = heading(question, note, help);
    const prefix = `  ${paint.cyan("›")} `;
    for (;;) {
      const typed = await read(prefix);
      const answer = typed || fallback;
      const problem = check(answer);
      rows += rowsOf(`${prefix}${reveal(typed)}`);
      if (!problem) {
        erase(rows);
        answered(question, answer ? reveal(answer) : "empty");
        return answer;
      }
      say(`    ${paint.red(problem)}`);
      rows += 1;
    }
  };

  const menu = async (question, options, { chosen, several, help }) => {
    let at = Math.max(0, options.findIndex((option) => chosen.includes(option.value)));
    const picked = new Set(chosen.filter((value) => options.some((option) => option.value === value)));
    const mark = (value) => (picked.has(value) ? paint.green("◉") : paint.dim("○"));
    const draw = () =>
      options.forEach(({ value, label }, index) => {
        const isHere = index === at;
        const text = fit(label, width() - 10);
        say(`  ${isHere ? paint.cyan("❯") : " "} ${several ? `${mark(value)} ` : ""}${isHere ? paint.bold(text) : text}`);
      });
    const top = heading(question, several ? "space marks, enter goes on" : "↑↓ and enter", help);
    draw();
    const result = await keys(({ text, name }) => {
      if (name === "return" || name === "enter") return { value: several ? options.map(({ value }) => value).filter((value) => picked.has(value)) : options[at].value };
      const step = { up: -1, k: -1, down: 1, j: 1 }[name] ?? 0;
      const typed = Number(text);
      if (step) at = (at + step + options.length) % options.length;
      else if (options[typed - 1]) at = typed - 1;
      else if (several && name === "space") {
        const { value } = options[at];
        if (!picked.delete(value)) picked.add(value);
      } else return undefined;
      erase(options.length);
      draw();
      return undefined;
    });
    erase(top + options.length);
    answered(question, several ? result.map((value) => labelOf(options, value)).join(", ") || "none" : labelOf(options, result));
    return result;
  };

  return {
    ask: (question, { fallback = "", ...rest } = {}) =>
      inquire(question, { fallback, ...rest, note: fallback && `enter takes ${fallback}`, read: readLine, reveal: (text) => text }),
    chooseOne: (question, options, chosen, { help } = {}) => menu(question, options, { chosen: [chosen], several: false, help }),
    chooseMany: (question, options, chosen = [], { help } = {}) => menu(question, options, { chosen, several: true, help }),
    confirm: (question, fallback = true, { help } = {}) => menu(question, YES_NO, { chosen: [fallback], several: false, help }),
    secret: (question, { help, check } = {}) =>
      inquire(question, { help, check, note: "hidden while you type", read: readMasked, reveal: (text) => MASK.repeat(Math.min(text.length, 12)) }),
    pause: async (text = "Enter goes on") => {
      say(`\n  ${paint.dim(text)}`);
      await keys(({ name }) => (name === "return" || name === "enter" ? { value: true } : undefined));
    },
    keys,
    ignoreKeys,
    close: () => input.pause(),
  };
};

export const openPrompt = (input = process.stdin, output = process.stdout) => {
  const screen = createScreen(output);
  const isInteractive = Boolean(input.isTTY && output.isTTY);
  const device = isInteractive ? createInteractive(input, output, screen) : createPiped(input, output, screen);
  return { ...screen, ...device, isInteractive, isTerminal: isInteractive, output };
};

export const remembering = (prompt, { known, save, replay }) => {
  let place = "";
  const recall = async (question, options, inquireWith) => {
    const key = `${place}: ${question}`;
    const isKnown = key in known;
    if (isKnown && replay && !options.check?.(known[key])) {
      prompt.answered(question, options.show?.(known[key]) ?? shown(known[key]));
      return known[key];
    }
    const answer = await inquireWith(isKnown ? known[key] : undefined);
    save(key, answer);
    return answer;
  };
  return {
    ...prompt,
    section: (title) => {
      place = title;
      prompt.section(title);
    },
    ask: (question, options = {}) => recall(question, options, (before) => prompt.ask(question, { ...options, fallback: before || options.fallback })),
    chooseOne: (question, options, chosen, more) =>
      recall(question, { show: (value) => labelOf(options, value) }, (before) => prompt.chooseOne(question, options, before ?? chosen, more)),
    chooseMany: (question, options, chosen, more) =>
      recall(question, { show: (values) => values.map((value) => labelOf(options, value)).join(", ") || "none" }, (before) =>
        prompt.chooseMany(question, options, before ?? chosen, more),
      ),
    confirm: (question, fallback, more) =>
      recall(question, { show: (value) => (value ? "Yes" : "No") }, (before) => prompt.confirm(question, before ?? fallback, more)),
  };
};

export const suggesting = (prompt) => {
  let title = "";
  const asked = (work) => {
    if (title) prompt.section(title);
    title = "";
    return work();
  };
  const isFine = (value, { check, isYours }) => !isYours && !check?.(value ?? "");
  return {
    ...prompt,
    section: (text) => {
      title = text;
    },
    ask: async (question, options = {}) => (isFine(options.fallback, options) ? (options.fallback ?? "") : asked(() => prompt.ask(question, options))),
    chooseOne: async (question, options, chosen, more = {}) => (isFine(chosen, more) ? chosen : asked(() => prompt.chooseOne(question, options, chosen, more))),
    chooseMany: async (question, options, chosen = [], more = {}) =>
      isFine(chosen, more) && !(more.isNeeded && chosen.length === 0) ? chosen : asked(() => prompt.chooseMany(question, options, chosen, more)),
  };
};
