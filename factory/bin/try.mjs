import path from "node:path";
import { loadConfig } from "../lib/config.mjs";
import { tryUnit } from "../lib/try-unit.mjs";

const START_SECONDS = 180;
const root = path.resolve(import.meta.dirname, "../..");
const [name] = process.argv.slice(2);
const { OPEN = "", RUN = "", WITH = "", START_TIMEOUT } = process.env;
const wordsOf = (text) => text.split(/\s+/).filter(Boolean);

const started = [];
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    await Promise.all(started.map((program) => program.stop()));
    process.exit(130);
  });
}

try {
  const problems = await tryUnit({
    root,
    config: loadConfig(root),
    name,
    open: wordsOf(OPEN),
    run: RUN,
    companions: wordsOf(WITH),
    seconds: Number(START_TIMEOUT) || START_SECONDS,
    say: (line) => console.log(line),
    onStart: (program) => started.push(program),
  });
  if (problems.length > 0) throw new Error(problems.join("\n"));
  console.log(`\n${name} was tried and is stopped again.`);
} catch (error) {
  console.error(`\n${name}: ${error.message}`);
  process.exitCode = 1;
}
