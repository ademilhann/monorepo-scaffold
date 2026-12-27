import path from "node:path";
import { readRaw } from "../lib/config.mjs";
import { openPrompt, Stopped, WentBack } from "../lib/prompt.mjs";
import { isInitialised } from "../lib/setup.mjs";
import { addProjects } from "../lib/steps/answers.mjs";

const root = path.resolve(import.meta.dirname, "../..");

const main = async (prompt) => {
  if (!isInitialised(root)) throw new Error("Run make init first.");
  await addProjects({ prompt, root, facts: { raw: readRaw(root) } });
  prompt.say("  make init-doctor installs new projects and shows what else they need.");
};

const prompt = openPrompt();
try {
  await main(prompt);
} catch (error) {
  if (error instanceof Stopped || error instanceof WentBack) prompt.say("\n  Nothing was changed.");
  else {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  }
} finally {
  prompt.close();
}
