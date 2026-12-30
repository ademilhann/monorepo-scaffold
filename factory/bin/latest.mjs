import path from "node:path";
import { takeLatest } from "../lib/changes.mjs";
import { loadConfig } from "../lib/config.mjs";

const root = path.resolve(import.meta.dirname, "../..");

try {
  const branch = loadConfig(root).repository.default_branch;
  const { isNew, title } = takeLatest(root, branch);
  console.log(`${isNew ? "Now you have" : "You already had"} the newest version of ${branch}. Its last change: ${title}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
