import path from "node:path";
import { loadConfig } from "../lib/config.mjs";
import { driftOf, syncFiles } from "../lib/render.mjs";

const root = path.resolve(import.meta.dirname, "../..");

const check = (config) => {
  const drift = driftOf(root, config);
  if (drift.length === 0) {
    console.log("Every generated file matches factory.yml.");
    return;
  }
  console.error(`${drift.map((line) => `  - ${line}`).join("\n")}\n\nRun make factory-sync and commit the result.`);
  process.exitCode = 1;
};

const sync = (config) => {
  const { written, seeded } = syncFiles(root, config);
  console.log(`${written.length} generated files are up to date.`);
  for (const file of seeded) console.log(`created ${file}`);
};

try {
  const config = loadConfig(root);
  if (config.projects.length === 0) console.log("factory.yml has no projects yet. make init generates the files.");
  else if (process.argv.includes("--check")) check(config);
  else sync(config);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
