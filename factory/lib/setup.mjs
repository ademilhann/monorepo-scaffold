import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadConfig, newPacks, packsFor, problemsOf, readRaw, readStacks } from "./config.mjs";
import { load } from "../vendor/js-yaml.mjs";
import { contextOf } from "./context.mjs";
import { withProject, withTarget, withValues } from "./factory-file.mjs";
import { readEnvFile, saveToEnvFile } from "./env-file.mjs";
import { envFolder, writeEnvFiles } from "./local-env.mjs";
import { bringParts, fillShelf, fitParts, lendParts, withFactoryFiles } from "./parts.mjs";
import { HOSTS, loadNewParts } from "./plugins.mjs";
import { syncFiles } from "./render.mjs";
import { createProject } from "./scaffold.mjs";
import { hasShelf } from "./shelf.mjs";
import { fillTokens } from "./template.mjs";
import { SCAFFOLD_ONLY } from "./update.mjs";

const IGNORED_FOLDER = /^\.sf\/$/m;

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
  for (const { files_in: folder } of HOSTS.filter(({ name }) => name !== config.repository.host)) rmSync(path.join(root, folder), { force: true, recursive: true });
  for (const file of SCAFFOLD_ONLY) rmSync(path.join(root, file), { force: true, recursive: true });
  if (existsSync(path.join(root, "LICENSE"))) renameSync(path.join(root, "LICENSE"), path.join(root, "factory/LICENSE"));
  writeFileSync(path.join(root, "README.md"), fillTokens(read(root, "factory/product/README.md"), contextOf(config)));
  writeFileSync(path.join(root, ".gitignore"), read(root, ".gitignore").replace(IGNORED_FOLDER, `${envFolder(config)}/`));
};

const moveMachineFolder = (root, from, config) => {
  const before = path.join(root, from);
  const after = path.join(root, envFolder(config));
  const early = readEnvFile(path.join(before, "deploy.env"));
  if (existsSync(before) && !existsSync(after)) renameSync(before, after);
  if (Object.keys(early).length > 0) rmSync(path.join(after, "deploy.env"), { force: true });
  writeEnvFiles(root, config);
  for (const [name, value] of Object.entries(early)) saveToEnvFile(path.join(after, "deploy.env"), name, value, { add: true });
};

const mayShelve = (root) => isInitialised(root) && existsSync(path.join(root, "templates"));

export const syncAll = async (root) => {
  if (!hasShelf(root) && mayShelve(root)) fillShelf(root);
  const config = loadConfig(root);
  fitParts(root, readRaw(root));
  await loadNewParts();
  return { config, ...syncFiles(root, config) };
};

export const changeFactoryFile = async (root, change) => {
  const file = path.join(root, "factory.yml");
  const before = read(root, "factory.yml");
  writeFileSync(file, change(before));
  try {
    return (await syncAll(root)).config;
  } catch (error) {
    writeFileSync(file, before);
    fitParts(root, load(before));
    throw error;
  }
};

export const whileBorrowing = async (root, work) => {
  const bring = async (places) => {
    lendParts(root, places);
    await loadNewParts();
  };
  try {
    return await work(bring);
  } finally {
    fitParts(root, readRaw(root));
  }
};

export const whileTrying = async (root, raw, work) => {
  if (bringParts(root, raw).length === 0) return work();
  try {
    await loadNewParts();
    return work();
  } finally {
    fitParts(root, readRaw(root));
  }
};

const withPacks = (text, wanted) => {
  const changed = withValues(text, "agents", { skill_packs: wanted });
  try {
    return load(changed).agents.skill_packs.join() === wanted.join() ? changed : text;
  } catch {
    return text;
  }
};

const packsAfter = (root, answers, isFirst) => {
  if (answers.agents?.skill_packs) return answers.agents.skill_packs;
  if (isFirst) return packsFor(answers.projects);
  const known = readRaw(root);
  const added = newPacks(known, answers.projects);
  return added.length > 0 && known.agents?.skill_packs ? [...known.agents.skill_packs, ...added] : undefined;
};

const createProjects = (root, config, projects) =>
  withFactoryFiles(root, ["templates"], () => projects.map((project) => createProject(root, config, project)));

export const applyAnswers = async (root, answers) => {
  const isFirst = !isInitialised(root);
  const packs = packsAfter(root, answers, isFirst);
  const before = loadConfig(root).agents.skill_packs;
  const machineFolder = envFolder({ product: { name: "sf", ...readRaw(root).product } });
  refuseExisting(root, answers.projects);
  const answered = factoryFileWith(read(root, "factory.yml"), answers);
  writeFileSync(path.join(root, "factory.yml"), packs ? withPacks(answered, packs) : answered);
  const config = loadConfig(root);
  const added = new Set(answers.projects.map((project) => project.name));
  const created = await createProjects(root, config, config.projects.filter((project) => added.has(project.name)));
  if (isFirst) becomeProduct(root, config);
  await syncAll(root);
  moveMachineFolder(root, machineFolder, config);
  return { config, created, packs: config.agents.skill_packs.filter((name) => !before.includes(name)) };
};
