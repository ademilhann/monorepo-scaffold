import { spawnSync } from "node:child_process";
import path from "node:path";
import { parseArgs } from "node:util";
import { isInitialised } from "../lib/setup.mjs";
import { markPrograms } from "../lib/steps/finish.mjs";
import { isWindows } from "../lib/system.mjs";
import { takeUpdate } from "../lib/update.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const { values: options } = parseArgs({
  options: {
    source: { type: "string", default: "https://github.com/ademilhann/sf-scaffold" },
    ref: { type: "string", default: "main" },
  },
});

const start = (command, ...args) => spawnSync(command, args, { cwd: root, stdio: "inherit" }).status === 0;
const listed = (files) => files.map((file) => `  ${file}`).join("\n");

const sayConflicts = (conflicts) => {
  console.log(`\nYou and the scaffold changed the same lines here:\n${listed(conflicts)}`);
  console.log("\nSolve them, git add them, then run make factory-sync && make factory-test.");
  process.exitCode = 1;
};

const update = () => {
  if (!isInitialised(root)) throw new Error("Run make init first.");
  const { isCurrent, latest, from, branch, changed, conflicts, kept } = takeUpdate(root, options);
  if (isCurrent) return console.log("The factory is up to date.");
  console.log(`From ${from.slice(0, 7)} to ${latest.slice(0, 7)}, on the branch ${branch}: ${changed.length} files.`);
  if (kept.length > 0) console.log(`\nThe scaffold dropped these, but you changed them, so they stay:\n${listed(kept)}`);
  if (conflicts.length > 0) return sayConflicts(conflicts);
  if (!start("make", "factory-sync") || !start("git", "add", "--all")) throw new Error("The generated files could not be written. The lines above say why.");
  if (isWindows) markPrograms(root);
  return console.log("\nNothing is committed yet. Look at git diff --cached, run make factory-test, then commit.");
};

try {
  update();
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}
