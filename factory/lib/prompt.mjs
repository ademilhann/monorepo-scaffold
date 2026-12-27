import { createInterface } from "node:readline";
import { Writable } from "node:stream";

const bold = (text) => (process.stdout.isTTY ? `\x1b[1m${text}\x1b[0m` : text);

const numbered = (options) => options.map(({ label }, index) => `  ${index + 1}) ${label}`).join("\n");

export const openPrompt = (input = process.stdin, output = process.stdout) => {
  let isSecret = false;
  const screen = new Writable({
    write(chunk, encoding, done) {
      if (!isSecret) output.write(chunk, encoding);
      done();
    },
  });
  const reader = createInterface({ input, output: screen, terminal: Boolean(input.isTTY) });
  const lines = reader[Symbol.asyncIterator]();
  const say = (text = "") => output.write(`${text}\n`);

  const readLine = async (question) => {
    reader.setPrompt(question);
    if (isSecret) output.write(question);
    reader.prompt();
    const { value, done } = await lines.next();
    if (done) throw new Error("The input ended before the last question.");
    return value.trim();
  };

  const ask = async (question, { fallback = "", check = () => "" } = {}) => {
    const hint = fallback ? ` [${fallback}]` : "";
    for (;;) {
      const answer = (await readLine(`${bold(question)}${hint}: `)) || fallback;
      const problem = check(answer);
      if (!problem) return answer;
      say(`  ${problem}`);
    }
  };

  const pick = async (question, options, chosen, { several }) => {
    const known = (value) => options.findIndex((option) => option.value === value) + 1;
    const fallback = chosen.map(known).join(",");
    const isValid = (numbers) => numbers.every((number) => options[number - 1]) && (several || numbers.length === 1);
    const parse = (text) => text.split(/[\s,]+/).filter(Boolean).map(Number);
    say(`${bold(question)}\n${numbered(options)}`);
    const answer = await ask(several ? "Numbers, separated by commas (0 for none)" : "Number", {
      fallback: fallback || (several ? "0" : ""),
      check: (text) => ((several && text === "0") || isValid(parse(text)) ? "" : "Type numbers from the list."),
    });
    return answer === "0" ? [] : [...new Set(parse(answer))].map((number) => options[number - 1].value);
  };

  return {
    say,
    ask,
    chooseOne: async (question, options, chosen) => (await pick(question, options, [chosen], { several: false }))[0],
    chooseMany: (question, options, chosen = []) => pick(question, options, chosen, { several: true }),
    confirm: async (question, fallback = true) => {
      const check = (text) => (/^(y|yes|n|no)$/i.test(text) ? "" : "Type y or n.");
      return /^y/i.test(await ask(`${question} (y/n)`, { fallback: fallback ? "y" : "n", check }));
    },
    secret: async (question) => {
      isSecret = true;
      try {
        return await readLine(`${question}: `);
      } finally {
        isSecret = false;
        say();
      }
    },
    close: () => reader.close(),
  };
};
