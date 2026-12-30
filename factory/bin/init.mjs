import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { startCommands, summaryOf } from "../lib/summary.mjs";
import { expandConfig, readRaw, readStacks } from "../lib/config.mjs";
import { envFolder } from "../lib/local-env.mjs";
import { hostOf } from "../lib/plugins.mjs";
import { openPrompt, Stopped, WentBack } from "../lib/prompt.mjs";
import { hostEnvFile } from "../lib/secrets.mjs";
import { openSession } from "../lib/session.mjs";
import { applyAnswers, isInitialised, refuseProblems } from "../lib/setup.mjs";
import { load } from "../vendor/js-yaml.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const { values: options } = parseArgs({
  options: {
    config: { type: "string" },
    "skip-install": { type: "boolean", default: false },
    doctor: { type: "boolean", default: false },
    list: { type: "boolean", default: false },
    apply: { type: "boolean", default: false },
    plan: { type: "boolean", default: false },
    yes: { type: "boolean", default: false },
  },
});

const make = (...targets) => spawnSync("make", targets, { cwd: root, stdio: "inherit" }).status === 0;

const createFromFile = async (prompt) => {
  if (isInitialised(root)) throw new Error("This repository is set up already. make add-project adds another project.");
  const answers = { targets: {}, projects: [], ...load(readFileSync(options.config, "utf8")) };
  const raw = { ...readRaw(root), ...answers };
  raw.agents = { ...raw.agents, skill_packs: answers.agents?.skill_packs };
  refuseProblems(root, raw);
  prompt.say(`\n${summaryOf(expandConfig(raw, readStacks(root))).join("\n")}\n`);
  const { config, created } = await applyAnswers(root, answers);
  prompt.say(`Created ${created.join(", ") || "no project"}.`);
  if (!options["skip-install"] && !make("install")) prompt.say("The dependencies are not installed yet.");
  prompt.say(`\nStart everything with make dev, or one of them:\n${startCommands(config).map((line) => `  ${line}`).join("\n")}`);
  prompt.say(`\nmake apply sets ${hostOf(config).called} up at once, with the tokens you write into ${envFolder(config)}/${hostEnvFile(config.repository.host)} and deploy.env.`);
  prompt.say("make init-doctor shows what is left and sets it up with you.");
};

const apply = async (session) => {
  if (!(await session.applyAll({ isAgreed: options.yes }))) process.exitCode = 1;
};

const setUp = async (prompt, session) => {
  if (options.list || (options.doctor && !prompt.isInteractive)) {
    if (!(await session.showPlain())) process.exitCode = 1;
    return;
  }
  let message = "";
  if (!options.doctor) {
    prompt.say(`\n  ${prompt.paint.bold("Your own software factory")}`);
    prompt.say(`  ${prompt.paint.dim("Every answer is saved at once. Ctrl-C stops; make init goes on where you were.")}`);
    const isCreated = await session.askFirstQuestions();
    if (!prompt.isInteractive) {
      await session.sayStart();
      return prompt.say("\nmake init-doctor shows what is left and sets it up with you.");
    }
    if (isCreated) message = await session.goOn();
  }
  await session.showBoard(message);
  return session.sayStart();
};

const prompt = openPrompt();
try {
  if (options.config) await createFromFile(prompt);
  else if (options.plan) await openSession(root, prompt).showPlan();
  else if (options.apply) await apply(openSession(root, prompt));
  else await setUp(prompt, openSession(root, prompt));
} catch (error) {
  if (error instanceof Stopped || error instanceof WentBack) prompt.say(`\n  Saved. ${prompt.paint.bold(options.doctor ? "make init-doctor" : "make init")} goes on where you stopped.`);
  else {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  }
} finally {
  prompt.close();
}
