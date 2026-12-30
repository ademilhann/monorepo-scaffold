import path from "node:path";
import { loadConfig, readRaw } from "../lib/config.mjs";
import { partsToChange } from "../lib/parts.mjs";
import { driftOf } from "../lib/render.mjs";
import { syncAll } from "../lib/setup.mjs";

const root = path.resolve(import.meta.dirname, "../..");

const PARTS = { create: "is missing", change: "does not match factory.yml", remove: "is not needed any more" };

const check = (config) => {
  const parts = partsToChange(root, readRaw(root)).map(({ kind, file }) => `${file} ${PARTS[kind]}`);
  const drift = parts.length > 0 ? parts : driftOf(root, config);
  if (drift.length === 0) {
    console.log("Every generated file matches factory.yml.");
    return;
  }
  console.error(`${drift.map((line) => `  - ${line}`).join("\n")}\n\nRun make factory-sync and commit the result.`);
  process.exitCode = 1;
};

const sync = async () => {
  const { written, seeded } = await syncAll(root);
  console.log(`${written.length} generated files are up to date.`);
  for (const file of seeded) console.log(`created ${file}`);
};

try {
  const config = loadConfig(root);
  if (config.projects.length === 0) console.log("factory.yml has no projects yet. make init generates the files.");
  else if (process.argv.includes("--check")) check(config);
  else await sync();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
