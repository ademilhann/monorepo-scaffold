import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadConfig, problemsOf, readRaw, readStacks } from "./config.mjs";
import { contextOf } from "./context.mjs";
import { withProject, withTarget, withValues } from "./factory-file.mjs";
import { envFolder, writeEnvFiles } from "./local-env.mjs";
import { syncFiles } from "./render.mjs";
import { createProject } from "./scaffold.mjs";
import { fillTokens } from "./template.mjs";

const SCAFFOLD_ONLY = [
  ".github/workflows/scaffold-ci.yml",
  ".github/ISSUE_TEMPLATE/feature.yml",
  "CHANGELOG.md",
  "CODE_OF_CONDUCT.md",
  "CONTRIBUTING.md",
  "SUPPORT.md",
];
const IGNORED_FOLDER = /^\.ms\/$/m;

const read = (root, file) => readFileSync(path.join(root, file), "utf8");

export const isInitialised = (root) => (readRaw(root).projects ?? []).length > 0;

export const factoryFileWith = (text, answers) => {
  const sections = ["product", "repository", "agents", "registry"];
  const valued = sections.reduce((known, section) => withValues(known, section, answers[section] ?? {}), text);
  const targeted = Object.entries(answers.targets ?? {}).reduce(
    (known, [name, target]) => withTarget(known, name, target),
    valued,
  );
  return (answers.projects ?? []).reduce(withProject, targeted);
};

export const refuseProblems = (root, raw) => {
  const problems = problemsOf(raw, readStacks(root));
  if (problems.length > 0) throw new Error(`These answers do not work:\n${problems.map((line) => `  - ${line}`).join("\n")}`);
};

const refuseExisting = (root, projects) => {
  const taken = projects.filter((project) => existsSync(path.join(root, project.path)));
  if (taken.length > 0) throw new Error(`${taken.map((project) => project.path).join(", ")} already exists`);
};

const becomeProduct = (root, config) => {
  for (const file of SCAFFOLD_ONLY) rmSync(path.join(root, file), { force: true });
  if (existsSync(path.join(root, "LICENSE"))) renameSync(path.join(root, "LICENSE"), path.join(root, "factory/LICENSE"));
  writeFileSync(path.join(root, "README.md"), fillTokens(read(root, "factory/product/README.md"), contextOf(config)));
  writeFileSync(path.join(root, ".gitignore"), read(root, ".gitignore").replace(IGNORED_FOLDER, `${envFolder(config)}/`));
};

export const applyAnswers = (root, answers) => {
  const isFirst = !isInitialised(root);
  refuseExisting(root, answers.projects);
  writeFileSync(path.join(root, "factory.yml"), factoryFileWith(read(root, "factory.yml"), answers));
  const config = loadConfig(root);
  const added = new Set(answers.projects.map((project) => project.name));
  const created = config.projects.filter((project) => added.has(project.name)).map((project) => createProject(root, config, project));
  if (isFirst) becomeProduct(root, config);
  syncFiles(root, config);
  writeEnvFiles(root, config);
  return { config, created };
};
