import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { skillPacksOf } from "../lib/config.mjs";
import { withValues } from "../lib/factory-file.mjs";
import { takePack } from "../lib/packs.mjs";
import { isInitialised } from "../lib/setup.mjs";
import { load } from "../vendor/js-yaml.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const text = { type: "string" };
const { values: options } = parseArgs({ options: { from: text, ref: text, folder: text, name: text, only: text } });

const packsIn = (content) => {
  try {
    return skillPacksOf(load(content).agents);
  } catch {
    return [];
  }
};

const choose = (name) => {
  const file = path.join(root, "factory.yml");
  const content = readFileSync(file, "utf8");
  if (packsIn(content).includes(name)) return;
  const changed = withValues(content, "agents", { skill_packs: [...packsIn(content), name] });
  if (!packsIn(changed).includes(name)) throw new Error(`The pack is in factory/plugins/packs/${name}. Add ${name} to skill_packs under agents in factory.yml yourself, its lines have another shape, then run make factory-sync.`);
  writeFileSync(file, changed);
};

try {
  if (!options.from) throw new Error("Say where the skills are: make skill-pack FROM=https://github.com/<owner>/<name> TAG=<version>");
  const { name, commit, hasLicense, skills } = takePack(root, { ...options, isOwn: isInitialised(root), only: options.only?.split(",").map((skill) => skill.trim()).filter(Boolean) });
  choose(name);
  console.log(`${name}${commit && ` at ${commit.slice(0, 7)}`} brings ${skills.join(", ")}`);
  if (!hasLicense) console.log("It has no license file, so ask its author whether you may copy it.");
  process.exitCode = spawnSync("make", ["factory-sync"], { cwd: root, stdio: "inherit" }).status ?? 1;
  console.log("\nYour agents will follow these texts. Read them with git diff before you commit.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
