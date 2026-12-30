import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after } from "node:test";
import { loadConfig } from "../lib/config.mjs";
import { syncFiles } from "../lib/render.mjs";
import { factoryFileWith } from "../lib/setup.mjs";
import { load } from "../vendor/js-yaml.mjs";

const source = path.resolve(import.meta.dirname, "../..");
const PLACES_AND_PROJECTS = /^targets:[\s\S]*?(?=^# -{20})/m;
const answers = load(readFileSync(path.join(import.meta.dirname, "answers.yml"), "utf8"));
export const untouched = readFileSync(path.join(source, "factory.yml"), "utf8").replace(PLACES_AND_PROJECTS, "targets: {}\n\nprojects: []\n\n");

export const openShop = ({ isCreated = true } = {}) => {
  const root = mkdtempSync(path.join(tmpdir(), "shop-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(path.join(source, "factory"), path.join(root, "factory"), { recursive: true });
  writeFileSync(path.join(root, "factory.yml"), isCreated ? factoryFileWith(untouched, answers) : untouched);
  if (isCreated) syncFiles(root, loadConfig(root));
  return root;
};
