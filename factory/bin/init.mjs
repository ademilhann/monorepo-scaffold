import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { checklistOf, startCommands, summaryOf } from "../lib/checklist.mjs";
import { expandConfig, readRaw, readStacks } from "../lib/config.mjs";
import { readMachine } from "../lib/machine.mjs";
import { openPrompt } from "../lib/prompt.mjs";
import { applyAnswers, isInitialised, refuseProblems } from "../lib/setup.mjs";
import { askEverything } from "../lib/wizard.mjs";
import { load } from "../vendor/js-yaml.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const { values: options } = parseArgs({
  options: {
    config: { type: "string" },
    "skip-install": { type: "boolean", default: false },
  },
});

const indent = (lines) => lines.map((line) => `  ${line}`).join("\n");
const make = (...targets) => spawnSync("make", targets, { cwd: root, stdio: "inherit" }).status === 0;

const answersOf = async (prompt) => {
  if (options.config) return load(readFileSync(options.config, "utf8"));
  prompt.say("This turns the scaffold into your repository. Enter takes the value in brackets.");
  return askEverything(prompt, readMachine(root));
};

const main = async (prompt) => {
  if (isInitialised(root)) throw new Error("This repository is set up already. make add-project adds another project.");
  const answers = { targets: {}, projects: [], ...(await answersOf(prompt)) };
  const raw = { ...readRaw(root), ...answers };
  refuseProblems(root, raw);
  prompt.say(`\n${summaryOf(expandConfig(raw, readStacks(root))).join("\n")}\n`);
  if (!options.config && !(await prompt.confirm("Create it?"))) return prompt.say("Nothing was changed.");

  const { config, created } = applyAnswers(root, answers);
  prompt.say(`\nCreated ${created.join(", ") || "no project"}.`);
  const isInstalled = !options["skip-install"] && make("install");
  if (!isInstalled) prompt.say("The dependencies are not installed yet: make doctor, then make install.");
  prompt.say(`\nStart everything with make dev, or one of them\n${indent(startCommands(config))}`);
  prompt.say(`\nLeft for you\n${indent(checklistOf(config).map((step, index) => `${index + 1}. ${step}`))}`);
  prompt.say("\nThen commit everything: git add -A && git commit -m \"chore: set up the repository\"");
};

const prompt = openPrompt();
try {
  await main(prompt);
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
} finally {
  prompt.close();
}
