import { spawn, spawnSync } from "node:child_process";
import { applyPlan, planOf, realFailures } from "./apply.mjs";
import { chooseStep, plainLines } from "./board.mjs";
import { startCommands } from "./summary.mjs";
import { readFacts } from "./facts.mjs";
import { openMemory } from "./memory.mjs";
import { Stopped, WentBack } from "./prompt.mjs";
import { nextOf, progressOf, stepsOf } from "./steps.mjs";

const OPENERS = { darwin: "open", linux: "xdg-open", win32: "explorer" };
const FRAMES = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const FRAME_TIME = 90;
const CLEAR = "\x1b[H\x1b[2J";
const FIRST_GROUP = "Your product";

const whileLooking = async (prompt, work) => {
  if (!prompt.isInteractive) return work();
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
  const start = (command, args, options) => spawnSync(command, args, { cwd: root, ...options });
  const reported = (what, { status, stderr, error }) => {
    if (status !== 0) throw new Error(`${what}: ${(error?.message ?? String(stderr)).trim().split("\n")[0]}`);
    prompt.say(`  ${prompt.paint.green("✓")} ${what}`);
  };
  const gh = (what, args, input) => reported(what, start("gh", args, { input, encoding: "utf8" }));
  return {
    run: (command, args, options) => start(command, args, { stdio: [prompt.isInteractive ? "inherit" : "ignore", "inherit", "inherit"], ...options }).status === 0,
    feed: (command, args, input) => reported(command, start(command, args, { input, encoding: "utf8" })),
    gh: {
      do: gh,
      send: (what, method, place, body) => gh(what, ["api", "--silent", "--method", method, place, ...(body ? ["--input", "-"] : [])], body && JSON.stringify(body)),
    },
    open: (address) => {
      prompt.say(`  ${prompt.paint.cyan(address)}\n`);
      if (!prompt.isInteractive) return;
      const opener = spawn(OPENERS[process.platform] ?? "xdg-open", [address], { stdio: "ignore", detached: true });
      opener.on("error", () => {});
      opener.unref();
    },
  };
};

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
      const { facts, steps } = await look();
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
      const { facts, steps } = await look();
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

  const applyAll = async ({ isAgreed }) => {
    const { facts, steps } = await look();
    if (!facts.isCreated) throw new Error("Nothing is created yet. Run make init first.");
    const { ready, left } = planOf(steps);
    if (ready.length === 0) {
      prompt.say("Nothing to apply.");
      sayLeft(left);
      return true;
    }
    prompt.say(`This is going to happen at ${facts.config.repository.owner}/${facts.config.repository.name}:\n${ready.map(({ apply }) => `  - ${apply.what}`).join("\n")}\n`);
    if (!isAgreed && !prompt.isInteractive) {
      prompt.say("Nothing was changed. YES=1 agrees without a question.");
      return false;
    }
    if (!isAgreed && !(await prompt.confirm("Go on?"))) return true;
    const refused = await applyPlan(ready, { root, prompt, memory, facts, ...tools });
    const after = await look();
    const failed = realFailures(refused, after.steps);
    for (const { step, problem } of failed) prompt.say(`  ${prompt.paint.red(`✗ ${step.title}: ${problem}`)}`);
    sayLeft(after.steps.filter(({ state }) => state === "missing"));
    return failed.length === 0;
  };

  const sayStart = async () => {
    const { facts } = await look();
    if (facts.isCreated) prompt.say(`\n  See it run: make dev, or one of them:\n${startCommands(facts.config).map((line) => `    ${line}`).join("\n")}`);
  };

  return { askFirstQuestions, goOn, showBoard, showPlain, applyAll, sayStart };
};

