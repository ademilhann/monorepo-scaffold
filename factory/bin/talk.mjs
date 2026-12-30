import { sendChanges } from "../lib/changes.mjs";
import { runCommand } from "../lib/commands.mjs";
import { loadConfig, readRaw } from "../lib/config.mjs";
import { createRemotePrompt } from "../lib/remote-prompt.mjs";
import { openSession } from "../lib/session.mjs";
import { keepTogether, stopGroup } from "../lib/system.mjs";
import { addProjects } from "../lib/steps/answers.mjs";

const root = process.cwd();
const [what, step] = process.argv.slice(2);

const send = (event) => process.send(event);
const receive = (id) =>
  new Promise((resolve) => {
    const listen = (answer) => {
      if (answer.question !== id) return;
      process.off("message", listen);
      resolve(answer);
    };
    process.on("message", listen);
  });

const prompt = createRemotePrompt({ send, receive });

const TALKS = {
  setup: async () => {
    const session = openSession(root, prompt);
    if (!(await session.askFirstQuestions())) return { isDone: false, text: "Nothing was created. Your answers are saved." };
    await session.catchUp();
    return { isDone: true, text: "Created. The list shows what comes next." };
  },
  step: async () => {
    await openSession(root, prompt).runOne(step);
    return { isDone: true, text: "" };
  },
  projects: async () => {
    await addProjects({ prompt, root, facts: { raw: readRaw(root) } });
    return { isDone: true, text: "" };
  },
  command: () => runCommand(step, { root, prompt, config: loadConfig(root), send: sendAll }),
  apply: async () => {
    const isApplied = await openSession(root, prompt).applyAll({ isAgreed: false });
    return { isDone: isApplied, text: isApplied ? "" : "Some of it was refused. The lines above say why." };
  },
};

const sendAll = async () => {
  await sendChanges(openSession(root, prompt));
  return { isDone: true, text: "" };
};

const outcomeOf = async () => {
  try {
    return await TALKS[what]();
  } catch (error) {
    return { isDone: false, text: error.message };
  }
};

const stopEverything = () => {
  try {
    stopGroup(process.pid, "SIGTERM");
  } finally {
    process.exit(1);
  }
};

process.on("disconnect", stopEverything);
await keepTogether();
const outcome = await outcomeOf();
process.send({ kind: "end", ...outcome }, () => process.exit(0));
