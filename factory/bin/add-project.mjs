import path from "node:path";
import { readRaw } from "../lib/config.mjs";
import { openPrompt } from "../lib/prompt.mjs";
import { applyAnswers, isInitialised, refuseProblems } from "../lib/setup.mjs";
import { askProject, chooseStacks } from "../lib/wizard.mjs";

const root = path.resolve(import.meta.dirname, "../..");

const main = async (prompt) => {
  if (!isInitialised(root)) throw new Error("Run make init first.");
  const raw = readRaw(root);
  const known = { product: raw.product, targets: raw.targets ?? {}, projects: [...raw.projects] };
  const added = [];
  for (const stack of await chooseStacks(prompt)) {
    const project = await askProject(prompt, known, stack);
    known.projects.push(project);
    added.push(project);
  }
  if (added.length === 0) return prompt.say("Nothing was changed.");
  refuseProblems(root, { ...raw, projects: known.projects });
  const { created } = applyAnswers(root, { projects: added });
  prompt.say(`\nCreated ${created.join(", ")}.`);
  for (const project of added) prompt.say(`  make ${project.name}-install`);
  prompt.say("  make factory-github, when it needs a new secret");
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
