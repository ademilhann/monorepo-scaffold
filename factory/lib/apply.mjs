const isHeldBack = (step, held) => Boolean(step.apply?.sendsCommit) && held;

const wouldChangeFiles = (steps) => steps.some(({ state, apply }) => state === "missing" && apply?.changesFiles);

export const planOf = (steps, { hasFileChanges = false } = {}) => {
  const held = hasFileChanges || wouldChangeFiles(steps);
  const open = steps.filter(({ state }) => state === "missing");
  const planned = new Set();
  for (const step of open) {
    if (step.apply && !isHeldBack(step, held) && step.blockedBy.every(({ id }) => planned.has(id))) planned.add(step.id);
  }
  return { ready: open.filter(({ id }) => planned.has(id)), left: open.filter(({ id }) => !planned.has(id)) };
};

export const applyPlan = async (ready, session) => {
  const failed = new Map();
  for (const step of ready) {
    const blocker = step.needs.find((id) => failed.has(id));
    try {
      if (blocker) throw new Error(`waits for "${failed.get(blocker).step.title}"`);
      await step.apply.run(session);
    } catch (error) {
      failed.set(step.id, { step, problem: error.message });
    }
  }
  return [...failed.values()];
};

const SIGNS = { create: "+", change: "~", remove: "-" };

const section = (title, lines) => (lines.length > 0 ? [title, ...lines.map((line) => `  ${line}`), ""] : []);

export const planLines = ({ files, ready, unsupported, leftovers }) => [
  ...section("Files in this repository", files.map(({ kind, file }) => `${SIGNS[kind]} ${file}`)),
  ...section("Outside", ready.map(({ apply }) => `${SIGNS[apply.kind ?? "create"]} ${apply.what}`)),
  ...section("Not possible here", unsupported.map(({ title, note }) => `! ${title}: ${note}`)),
  ...section("factory.yml does not need it any more; nothing deletes it", leftovers.map((name) => `? ${name}`)),
];

export const realFailures = (failed, steps) => {
  const open = new Set(steps.filter(({ state }) => state === "missing").map(({ id }) => id));
  return failed.filter(({ step }) => open.has(step.id));
};
