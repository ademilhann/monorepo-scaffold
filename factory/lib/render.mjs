import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { agentToolFiles } from "./agents.mjs";
import { contextOf } from "./context.mjs";
import { manifestFiles } from "./manifests.mjs";
import { codeOwnersFile, dependabotFile, projectsMakefile, withProjectTables } from "./repository-files.mjs";
import { requestRulesFiles } from "./request-rules.mjs";
import { renderTemplate } from "./template.mjs";

const RECORD = "factory/generated.json";
const PINNED = /(uses: )([\w.-]+\/[\w./-]+)@(\S+)( # \S+)?/g;
const TABLE_FILES = ["AGENTS.md", "README.md"];

const WORKFLOW_FLAGS = {
  "agent.yml": "agent",
  "security.yml": "code_scanning",
  "ci-failure-analysis.yml": "agent",
  "mobile.yml": "mobile",
  "release-mobile.yml": "mobile",
  "deploy.yml": "units",
  "merge-release.yml": "units",
  "release-unit.yml": "units",
  "release-on-approve.yml": "units",
  "release-approval-trigger.yml": "units",
  "release-rollback.yml": "units",
};

const read = (root, file) => readFileSync(path.join(root, file), "utf8");
const readIfThere = (root, file) => (existsSync(path.join(root, file)) ? read(root, file) : undefined);

const noticeFor = (source) => `# Generated from ${source} and factory.yml by "make factory-sync". Do not edit.\n\n`;

const withoutPins = (text) => text.replace(PINNED, "$1$2");

const keepPins = (text, current) => {
  const pins = new Map([...(current ?? "").matchAll(PINNED)].map(([, , action, ref, comment = ""]) => [action, `${ref}${comment}`]));
  return text.replace(PINNED, (whole, uses, action) => (pins.has(action) ? `${uses}${action}@${pins.get(action)}` : whole));
};

const workflowFiles = (root, context) =>
  readdirSync(path.join(root, "factory/workflows"))
    .filter((file) => !(file in WORKFLOW_FLAGS) || context.flags[WORKFLOW_FLAGS[file]])
    .map((file) => [file, `factory/workflows/${file}`])
    .map(([file, source]) => [
      `.github/workflows/${file}`,
      noticeFor(source) + renderTemplate(read(root, source), context, context.flags),
    ]);

const actionFiles = (root, context) =>
  readdirSync(path.join(root, "factory/actions"))
    .filter((name) => name !== "run-agent" || context.flags.agent)
    .map((name) => [name, `factory/actions/${name}/action.yml`])
    .map(([name, source]) => [
      `.github/actions/${name}/action.yml`,
      noticeFor(source) + renderTemplate(read(root, source), context, context.flags),
    ]);

const plainFiles = (root, context) =>
  readdirSync(path.join(root, "factory/files"), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(path.join(root, "factory/files"), path.join(entry.parentPath, entry.name)))
    .map((file) => file.split(path.sep).join("/"))
    .map((file) => [file, renderTemplate(read(root, `factory/files/${file}`), context, context.flags)]);

const dependabotFiles = (root, config) =>
  config.ci.dependabot.enabled
    ? [[".github/dependabot.yml", noticeFor("factory/lib/repository-files.mjs") + dependabotFile(root, config)]]
    : [];

export const generatedFiles = (root, config) => {
  const context = contextOf(config);
  const files = Object.fromEntries([
    ...workflowFiles(root, context),
    ...actionFiles(root, context),
    ...plainFiles(root, context),
    ...dependabotFiles(root, config),
    [".github/CODEOWNERS", noticeFor("factory/lib/repository-files.mjs") + codeOwnersFile(config)],
    ["make/projects.mk", noticeFor("factory/lib/repository-files.mjs") + projectsMakefile(config)],
    ...Object.entries(agentToolFiles(root, context)),
    ...requestRulesFiles(config),
  ]);
  return Object.fromEntries(
    Object.entries(files).map(([file, text]) => [file, keepPins(text, readIfThere(root, file))]),
  );
};

const tableFiles = (root, config) =>
  TABLE_FILES.map((file) => [file, readIfThere(root, file)])
    .filter(([, text]) => text !== undefined)
    .map(([file, text]) => [file, withProjectTables(text, config)]);

const write = (root, file, text) => {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
};

const recorded = (root) => JSON.parse(readIfThere(root, RECORD) ?? "[]");

const staleFiles = (root, files) => recorded(root).filter((file) => !(file in files) && existsSync(path.join(root, file)));

export const syncFiles = (root, config) => {
  const files = generatedFiles(root, config);
  for (const file of staleFiles(root, files)) rmSync(path.join(root, file));
  for (const [file, text] of [...Object.entries(files), ...tableFiles(root, config)]) write(root, file, text);
  const seeds = Object.entries(manifestFiles(config)).filter(([file]) => !existsSync(path.join(root, file)));
  for (const [file, text] of seeds) write(root, file, text);
  write(root, RECORD, `${JSON.stringify(Object.keys(files).sort(), null, 2)}\n`);
  return { written: Object.keys(files), seeded: seeds.map(([file]) => file) };
};

export const driftOf = (root, config) => {
  const files = generatedFiles(root, config);
  const changed = [...Object.entries(files), ...tableFiles(root, config)]
    .filter(([file, text]) => withoutPins(readIfThere(root, file) ?? "") !== withoutPins(text))
    .map(([file]) => `${file} does not match factory.yml`);
  const stale = staleFiles(root, files).map((file) => `${file} is no longer generated`);
  const missing = Object.keys(manifestFiles(config))
    .filter((file) => !existsSync(path.join(root, file)))
    .map((file) => `${file} is missing`);
  return [...changed, ...stale, ...missing];
};
