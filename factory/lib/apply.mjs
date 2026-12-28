export const planOf = (steps) => {
  const open = steps.filter(({ state }) => state === "missing");
  const planned = new Set();
  for (const step of open) {
    if (step.apply && step.blockedBy.every(({ id }) => planned.has(id))) planned.add(step.id);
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

export const realFailures = (failed, steps) => {
  const open = new Set(steps.filter(({ state }) => state === "missing").map(({ id }) => id));
  return failed.filter(({ step }) => open.has(step.id));
};
