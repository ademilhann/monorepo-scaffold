import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { load } from "../vendor/js-yaml.mjs";
import { expandConfig, problemsOf, readStacks } from "./config.mjs";
import { lineChanges } from "./line-changes.mjs";
import { changesOf } from "./render.mjs";
import { fieldsOf, settingsOf, settingsProblems, withSettings } from "./settings.mjs";
import { partsToChange } from "./parts.mjs";
import { changeFactoryFile, isInitialised, whileTrying } from "./setup.mjs";

export class Outdated extends Error {}

const read = (root) => readFileSync(path.join(root, "factory.yml"), "utf8");

export const versionOf = (text) => createHash("sha256").update(text).digest("hex");

const understand = (root, text) => {
  try {
    const raw = load(text);
    const problems = raw && typeof raw === "object" ? problemsOf(raw, readStacks(root)) : ["factory.yml is empty"];
    return { raw, problems };
  } catch (error) {
    return { problems: [error.message] };
  }
};

export const readFactory = (root) => {
  const text = read(root);
  const { raw, problems } = understand(root, text);
  const groups = problems.length === 0 ? settingsOf(raw, expandConfig(raw, readStacks(root))) : [];
  return { text, version: versionOf(text), problems, groups };
};

const wantedText = (root, { text, changes }) => {
  if (text !== undefined) return { text, problems: [] };
  const { text: before, groups } = readFactory(root);
  const fields = fieldsOf(groups);
  const problems = settingsProblems(fields, changes);
  if (problems.length > 0) return { text: before, problems };
  return { text: withSettings(before, fields, changes), problems };
};

export const previewOf = async (root, wanted) => {
  const before = read(root);
  if (wanted.version && wanted.version !== versionOf(before)) throw new Outdated("factory.yml was changed somewhere else in the meantime. Look at it again, then repeat your change.");
  const { text, problems: refused } = wantedText(root, wanted);
  const { raw, problems } = refused.length > 0 ? { problems: refused } : understand(root, text);
  if (problems.length > 0) return { text, problems, lines: lineChanges(before, text), files: [] };
  const parts = partsToChange(root, raw);
  const generated = await whileTrying(root, raw, () => changesOf(root, expandConfig(raw, readStacks(root))));
  return { text, problems, lines: lineChanges(before, text), files: [...parts, ...generated] };
};

export const saveFactory = async (root, wanted) => {
  if (!isInitialised(root)) throw new Error("Nothing is created yet. Answer the first questions, then change the settings.");
  const preview = await previewOf(root, wanted);
  if (preview.problems.length > 0) throw new Error(`This does not work:\n${preview.problems.map((line) => `  - ${line}`).join("\n")}`);
  await changeFactoryFile(root, () => preview.text);
  return preview;
};
