import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { agentToolFiles } from "./agent-files.mjs";
import { isText } from "./agent-parts.mjs";
import { contextOf } from "./context.mjs";
import { HOSTS, hostOf, partsOf } from "./plugins.mjs";
import { projectsMakefile, withProjectTables } from "./repository-files.mjs";
import { requestRulesFiles } from "./request-rules.mjs";
import { targetFiles } from "./target-files.mjs";
import { renderTemplate } from "./template.mjs";

const SHEBANG = "#!";
const RECORD = "factory/generated.json";
const PINNED = /(uses: )([\w.-]+\/[\w./-]+)@(\S+)( # \S+)?/g;
const TABLE_FILES = ["AGENTS.md", "README.md"];

const read = (root, file) => readFileSync(path.join(root, file), "utf8");
const readIfThere = (root, file) => (existsSync(path.join(root, file)) ? read(root, file) : undefined);

const noticeFor = (source) => `# Generated from ${source} and factory.yml by "make factory-sync". Do not edit.\n\n`;

const withoutPins = (text) => text.replace(PINNED, "$1$2");

const keepPins = (text, current) => {
  const pins = new Map([...(current ?? "").matchAll(PINNED)].map(([, , action, ref, comment = ""]) => [action, `${ref}${comment}`]));
  return text.replace(PINNED, (whole, uses, action) => (pins.has(action) ? `${uses}${action}@${pins.get(action)}` : whole));
};

const HOST_PARTS = await partsOf(HOSTS, "files.mjs");

const folderFiles = (root, folder) =>
  existsSync(path.join(root, folder))
    ? readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(path.join(root, folder), path.join(entry.parentPath, entry.name)))
        .map((file) => file.split(path.sep).join("/"))
    : [];

const plainFiles = (root, folder, context) =>
  folderFiles(root, folder).map((file) => [file, renderTemplate(read(root, `${folder}/${file}`), context, context.flags)]);

const hostFiles = (root, config, context) => {
  const { name } = hostOf(config);
  const folder = `factory/plugins/hosts/${name}`;
  const render = (source) => noticeFor(source) + renderTemplate(read(root, source), context, context.flags);
  const notice = noticeFor(`${folder}/files.mjs`);
  return [...plainFiles(root, `${folder}/files`, context), ...HOST_PARTS[name].filesOf({ root, config, context, folder, render, notice, list: (place) => folderFiles(root, place) })];
};

export const generatedFiles = (root, config) => {
  const context = contextOf(config);
  const files = Object.fromEntries([
    ...hostFiles(root, config, context),
    ...plainFiles(root, "factory/files", context),
    ["make/projects.mk", noticeFor("factory/lib/repository-files.mjs") + projectsMakefile(config)],
    ...Object.entries(agentToolFiles(root, context)),
    ...requestRulesFiles(config),
  ]);
  return Object.fromEntries(
    Object.entries(files).map(([file, text]) => [file, isText(text) ? keepPins(text, readIfThere(root, file)) : text]),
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
  if (isText(text) && text.startsWith(SHEBANG)) chmodSync(target, 0o755);
};

const recorded = (root) => JSON.parse(readIfThere(root, RECORD) ?? "[]");

const isDifferent = (root, file, content) => {
  if (isText(content)) return withoutPins(readIfThere(root, file) ?? "") !== withoutPins(content);
  return !existsSync(path.join(root, file)) || !content.equals(readFileSync(path.join(root, file)));
};

const staleFiles = (root, files) => recorded(root).filter((file) => !(file in files) && existsSync(path.join(root, file)));

const remove = (root, file) => {
  rmSync(path.join(root, file));
  for (let folder = path.dirname(file); folder !== "." && readdirSync(path.join(root, folder)).length === 0; folder = path.dirname(folder)) {
    rmdirSync(path.join(root, folder));
  }
};

export const syncFiles = (root, config) => {
  const files = generatedFiles(root, config);
  for (const file of staleFiles(root, files)) remove(root, file);
  for (const [file, text] of [...Object.entries(files), ...tableFiles(root, config)]) write(root, file, text);
  const seeds = Object.entries(targetFiles(config)).filter(([file]) => !existsSync(path.join(root, file)));
  for (const [file, text] of seeds) write(root, file, text);
  write(root, RECORD, `${JSON.stringify(Object.keys(files).sort(), null, 2)}\n`);
  return { written: Object.keys(files), seeded: seeds.map(([file]) => file) };
};

export const changesOf = (root, config) => {
  const files = generatedFiles(root, config);
  const changed = [...Object.entries(files), ...tableFiles(root, config)]
    .filter(([file, text]) => isDifferent(root, file, text))
    .map(([file]) => ({ kind: existsSync(path.join(root, file)) ? "change" : "create", file }));
  const stale = staleFiles(root, files).map((file) => ({ kind: "remove", file }));
  const missing = Object.keys(targetFiles(config))
    .filter((file) => !existsSync(path.join(root, file)))
    .map((file) => ({ kind: "create", file }));
  return [...changed, ...stale, ...missing];
};

const DRIFT = { change: "does not match factory.yml", remove: "is no longer generated", create: "is missing" };

export const driftOf = (root, config) => changesOf(root, config).map(({ kind, file }) => `${file} ${DRIFT[kind]}`);
