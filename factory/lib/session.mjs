import { spawnSync } from "node:child_process";
import { applyPlan, planLines, planOf, realFailures } from "./apply.mjs";
import { chooseStep, plainLines } from "./board.mjs";
import { startCommands } from "./summary.mjs";
import { readFacts } from "./facts.mjs";
import { openMemory } from "./memory.mjs";
import { openAddress } from "./open-address.mjs";
import { Stopped, WentBack } from "./prompt.mjs";
import { partsToChange } from "./parts.mjs";
import { changesOf } from "./render.mjs";
import { syncAll } from "./setup.mjs";
import { leftoverSecrets } from "./secrets.mjs";
import { startable } from "./system.mjs";
import { automaticOf, nextOf, progressOf, stepsOf } from "./steps.mjs";

const FRAMES = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const FRAME_TIME = 90;
const CLEAR = "\x1b[H\x1b[2J";
const FIRST_GROUP = "Your product";

const whileLooking = async (prompt, work) => {
  if (!prompt.isTerminal) return work();
  let frame = 0;
  const { output, paint } = prompt;
  const draw = () => output.write(`\r  ${paint.cyan(FRAMES[frame++ % FRAMES.length])} ${paint.dim("Looking at what is there")}`);
  draw();
  const timer = setInterval(draw, FRAME_TIME);
  try {
    return await prompt.ignoreKeys(work);
  } finally {
    clearInterval(timer);
    output.write("\r\x1b[K");
  }
};

const toolsOf = (root, prompt) => {
  const start = (command, args, options) => spawnSync(...startable(command, args), { cwd: root, ...options });
  const reported = (what, { status, stderr, error }) => {
    if (status !== 0) throw new Error(`${what}: ${(error?.message ?? String(stderr)).trim().split("\n")[0]}`);
    prompt.done(what);
  };
  const gh = (what, args, input) => reported(what, start("gh", args, { input, encoding: "utf8" }));
  return {
    run: (command, args, options) => start(command, args, { stdio: [prompt.isTerminal ? "inherit" : "ignore", "inherit", "inherit"], ...options }).status === 0,
    feed: (command, args, input) => reported(command, start(command, args, { input, encoding: "utf8" })),
    gh: {
      do: gh,
      send: (what, method, place, body) => gh(what, ["api", "--silent", "--method", method, place, ...(body ? ["--input", "-"] : [])], body && JSON.stringify(body)),
    },
    open: (address) => {
      prompt.say(`  ${prompt.paint.cyan(address)}\n`);
      if (!prompt.isInteractive) return;
      openAddress(address);
    },
  };
};

const sizeOf = ({ files, ready }) => files.length + ready.length;

const nameOf = ({ isCreated, raw, draft }) => (isCreated ? raw.product.title || raw.product.name : draft.product?.title ?? "Your product");

export const openSession = (root, prompt) => {
  const memory = openMemory(root);
  const tools = toolsOf(root, prompt);
  const look = async () => {
    const facts = await whileLooking(prompt, () => readFacts(root, memory));
    return { facts, steps: stepsOf(facts) };
  };

  const runStep = async (step, facts) => {
    if (step.blockedBy.length > 0) return `First: ${step.blockedBy.map(({ title }) => title).join(", ")}`;
    if (prompt.isInteractive && facts.isCreated) prompt.say(`\n  ${prompt.paint.dim(step.group)} ${prompt.paint.dim("›")} ${prompt.paint.bold(step.title)}\n`);
    await step.run({ root, prompt, memory, facts, ...tools });
    return "";
  };

  const triedAlone = new Set();

  const catchUp = async () => {
    for (;;) {
      const known = await look();
      const step = known.facts.isCreated && prompt.isInteractive && automaticOf(known.steps, triedAlone);
      if (!step) return known;
      triedAlone.add(step.id);
      prompt.say(`\n  ${prompt.paint.dim("Done for you:")} ${prompt.paint.bold(step.title)}\n`);
      try {
        await (step.apply?.run ?? step.run)({ root, prompt, memory, facts: known.facts, ...tools });
      } catch (error) {
        if (error instanceof Stopped) throw error;
        prompt.say(`\n  ${prompt.paint.red(`✗ ${error.message}`)}`);
      }
    }
  };

  const recallAnswers = ({ facts, steps }) => {
    const answered = steps.filter(({ group, state }) => group === FIRST_GROUP && state === "done");
    if (facts.isCreated || answered.length === 0) return;
    prompt.section("Answered before");
    for (const { title, note } of answered) prompt.answered(title, note);
  };

  const askFirstQuestions = async () => {
    recallAnswers(await look());
    for (;;) {
      const { facts, steps } = await look();
      const step = nextOf(steps);
      if (facts.isCreated || !step || step.group !== FIRST_GROUP) return facts.isCreated;
      await runStep(step, facts);
      if (step.id === "create") return (await look()).facts.isCreated;
    }
  };

  const attempt = async (step, facts, { waits = false } = {}) => {
    try {
      const problem = await runStep(step, facts);
      if (waits && !problem) await prompt.pause("enter goes back to the list");
      return problem && prompt.paint.yellow(problem);
    } catch (error) {
      if (error instanceof Stopped) throw error;
      if (error instanceof WentBack) return "";
      prompt.say(`\n  ${prompt.paint.red(`✗ ${error.message}`)}`);
      if (waits) await prompt.pause("enter goes back to the list");
      return prompt.paint.red(`${step.title} is not finished yet`);
    }
  };

  const goOn = async () => {
    const skipped = new Set();
    let tried = "";
    for (;;) {
      const { facts, steps } = await catchUp();
      const last = steps.find(({ id }) => id === tried);
      if (last?.state === "missing") prompt.say(`\n  ${prompt.paint.red(`✗ ${last.title} is still open: ${last.note}`)}`);
      const step = nextOf(steps, skipped);
      if (!step) return "";
      const { done, total } = progressOf(steps);
      const choice = await prompt.chooseOne(
        `Next: ${step.title}`,
        [
          { value: "run", label: "Set it up now" },
          { value: "skip", label: "Later, show me the one after it" },
          { value: "list", label: "Show the whole list" },
        ],
        "run",
        { help: `${done} of ${total} done. ${step.group}: ${step.note}` },
      );
      if (choice === "list") return "";
      skipped.add(step.id);
      tried = choice === "run" ? step.id : "";
      if (choice === "run") await attempt(step, facts);
    }
  };

  const showBoard = async (firstMessage = "") => {
    let message = firstMessage;
    let last = "";
    for (;;) {
      const { facts, steps } = await catchUp();
      const next = nextOf(steps);
      const known = steps.findIndex(({ id }) => id === last);
      const isStillOpen = known >= 0 && steps[known].state !== "done";
      const at = isStillOpen || !next ? Math.max(0, known) : steps.indexOf(next);
      const { action, at: chosen } = await chooseStep(prompt, { name: nameOf(facts), steps, at, message });
      message = "";
      if (action === "leave") return;
      if (action === "refresh") continue;
      const step = action === "next" ? next : steps[chosen];
      if (!step) continue;
      last = step.id;
      prompt.output.write(CLEAR);
      message = await attempt(step, facts, { waits: true });
    }
  };

  const runOne = async (id) => {
    const { facts, steps } = await look();
    const step = steps.find((candidate) => candidate.id === id);
    if (!step) throw new Error(`There is no step "${id}" any more.`);
    const problem = await runStep(step, facts);
    if (problem) throw new Error(problem);
    await catchUp();
  };

  const showPlain = async () => {
    const { facts, steps } = await look();
    const { done, total } = progressOf(steps);
    prompt.say(`${nameOf(facts)}: ${done} of ${total} done\n\n${plainLines(steps).join("\n")}`);
    return done === total;
  };

  const sayLeft = (steps) => {
    if (steps.length === 0) return;
    prompt.say(`\nStill open; make init-doctor does it with you:\n${plainLines(steps).map((line) => `  ${line}`).join("\n")}`);
  };

  const readPlan = async () => {
    const { facts, steps } = await look();
    if (!facts.isCreated) throw new Error("Nothing is created yet. Run make init first.");
    const files = [...partsToChange(root, facts.raw), ...changesOf(root, facts.config)];
    return {
      facts,
      files,
      ...planOf(steps, { hasFileChanges: files.length > 0 }),
      unsupported: steps.filter(({ state, apply, isOutOfReach }) => state === "optional" && (apply || isOutOfReach)),
      leftovers: leftoverSecrets(facts.config, facts.host.secrets),
    };
  };

  const sayPlan = (plan) => {
    const { owner, name } = plan.facts.config.repository;
    const size = sizeOf(plan);
    prompt.say(`${owner}/${name}: ${size === 0 ? "nothing to apply" : `${size} to apply`}\n`);
    for (const line of planLines(plan)) prompt.say(line);
  };

  const showPlan = async () => {
    const plan = await readPlan();
    sayPlan(plan);
    sayLeft(plan.left);
    prompt.say(sizeOf(plan) > 0 ? "\nNothing was changed. make apply does it." : "\nNothing was changed.");
  };

  const applyAll = async ({ isAgreed }) => {
    const plan = await readPlan();
    const { facts, files, ready, left } = plan;
    sayPlan(plan);
    if (sizeOf(plan) === 0) {
      sayLeft(left);
      return true;
    }
    if (!isAgreed && !prompt.isInteractive) {
      prompt.say("Nothing was changed. YES=1 agrees without a question.");
      return false;
    }
    if (!isAgreed && !(await prompt.confirm("Go on?"))) return true;
    if (files.length > 0) await syncAll(root);
    const refused = await applyPlan(ready, { root, prompt, memory, facts, ...tools });
    const after = await look();
    const failed = realFailures(refused, after.steps);
    for (const { step, problem } of failed) prompt.say(`  ${prompt.paint.red(`✗ ${step.title}: ${problem}`)}`);
    if (files.length > 0 || ready.some(({ apply }) => apply.changesFiles)) prompt.say("\nFiles changed. Commit them, then run make apply once more for what waits for the commit.");
    sayLeft(after.steps.filter(({ state }) => state === "missing"));
    return failed.length === 0;
  };

  const sayStart = async () => {
    const { facts } = await look();
    if (facts.isCreated) prompt.say(`\n  See it run: make dev, or one of them:\n${startCommands(facts.config).map((line) => `    ${line}`).join("\n")}`);
  };

  return { askFirstQuestions, catchUp, goOn, runOne, showBoard, showPlain, showPlan, applyAll, sayStart };
};

