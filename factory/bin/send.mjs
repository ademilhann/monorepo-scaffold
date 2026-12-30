import path from "node:path";
import { sendChanges } from "../lib/changes.mjs";
import { openPrompt, Stopped, WentBack } from "../lib/prompt.mjs";
import { openSession } from "../lib/session.mjs";
import { isInitialised } from "../lib/setup.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const prompt = openPrompt();
try {
  if (!isInitialised(root)) throw new Error("Run make init first.");
  await sendChanges(openSession(root, prompt));
} catch (error) {
  if (!(error instanceof Stopped || error instanceof WentBack)) {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  }
} finally {
  prompt.close();
}
