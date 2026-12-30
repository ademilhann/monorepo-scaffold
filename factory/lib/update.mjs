import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { load } from "../vendor/js-yaml.mjs";
import { chosenIn, isShelved, isWritten, viewOf } from "./parts.mjs";
import { entriesFrom, SHELF, writeShelf } from "./shelf.mjs";

export const SCAFFOLD_ONLY = [
  ".github/workflows/scaffold-ci.yml",
  ".github/workflows/site.yml",
  ".github/ISSUE_TEMPLATE/feature.yml",
  "CHANGELOG.md",
  "CODE_OF_CONDUCT.md",
  "CONTRIBUTING.md",
  "SUPPORT.md",
  "factory/tests/site.test.mjs",
  "site",
];

const SHARED = ["factory", "factory.yml", "scripts", "make", "Makefile", "make.cmd", ".gitattributes", ".githooks", "templates", "AGENTS.md", "doc"];
const RECORD = "factory/scaffold.json";
const OWN = [...SCAFFOLD_ONLY, RECORD, SHELF, "factory/documents.json", "factory/generated.json", "make/projects.mk", "doc/superpowers", "doc/changelog"];
const LARGEST = 256 * 1024 * 1024;
const EXECUTABLE = "100755";
const LINK = "120000";
const MOST_CONFLICTS = 127;
const FACTORY_FILE = "factory.yml";
const RULES = /^# -{20,}$/m;

const isInside = (file, places) => places.some((place) => file === place || file.startsWith(`${place}/`));

const gitIn = (root) => {
  const call = (args, options) => spawnSync("git", ["-C", root, ...args], { maxBuffer: LARGEST, ...options });
  const bytes = (...args) => {
    const { status, stdout, stderr } = call(args);
    if (status !== 0) throw new Error(`git ${args[0]}: ${String(stderr).trim().split("\n")[0]}`);
    return stdout;
  };
  return {
    call,
    bytes,
    text: (...args) => bytes(...args).toString("utf8").trim(),
    feed: (input, ...args) => {
      const { status, stderr } = call(args, { input });
      if (status !== 0) throw new Error(`git ${args[0]}: ${String(stderr).trim()}`);
    },
  };
};

const filesOf = (git, commit) =>
  new Map(
    git
      .bytes("ls-tree", "-r", "-z", commit, "--", ...SHARED)
      .toString("utf8")
      .split("\0")
      .filter(Boolean)
      .map((line) => /^(\d+) \w+ (\w+)\t([^]+)$/.exec(line))
      .map(([, mode, blob, file]) => [file, { mode, blob }])
      .filter(([file]) => !isInside(file, OWN)),
  );

const HEADER = /^\w+ \w+ (\d+)$/;

const contentsOf = (git, blobs) => {
  const input = blobs.map((blob) => `${blob}\n`).join("");
  const { stdout } = git.call(["cat-file", "--batch"], { input });
  const contents = new Map();
  let at = 0;
  for (const blob of blobs) {
    const end = stdout.indexOf("\n", at);
    const size = Number(HEADER.exec(stdout.toString("utf8", at, end))[1]);
    contents.set(blob, stdout.subarray(end + 1, end + 1 + size));
    at = end + size + 2;
  }
  return contents;
};

const readFiles = (git, files, isWanted) => {
  const wanted = [...files].filter(([file]) => isWanted(file));
  const contents = contentsOf(git, [...new Set(wanted.map(([, { blob }]) => blob))]);
  return wanted.map(([file, { mode, blob }]) => ({ file, bytes: contents.get(blob), run: mode === EXECUTABLE }));
};

const keep = (git, text) => {
  const { stdout } = git.call(["hash-object", "-w", "--stdin"], { input: text });
  return stdout.toString("utf8").trim();
};

const asSeenBy = (git, files, chosen, ours) => {
  const texts = new Map(readFiles(git, files, isWritten).map(({ file, bytes }) => [file, bytes.toString("utf8")]));
  const entries = Object.fromEntries([...files].map(([file, entry]) => [file, texts.has(file) ? { ...entry, text: texts.get(file) } : entry]));
  const seen = viewOf(entries, chosen);
  const written = Object.entries(seen).map(([file, { mode, blob, text }]) => [file, { mode, blob: text === texts.get(file) ? blob : keep(git, text) }]);
  const leftOvers = [...files].filter(([file]) => !(file in seen) && ours?.has(file));
  return new Map([...written, ...leftOvers]);
};

const isSame = (one, other) => one?.blob === other?.blob && one?.mode === other?.mode;

const COUNTED = [...SHARED, ...OWN.map((place) => `:(exclude)${place}`)];

const distanceOf = (git, commit) =>
  git
    .text("diff", "--numstat", "--no-renames", commit, "HEAD", "--", ...COUNTED)
    .split("\n")
    .flatMap((line) => line.split("\t").slice(0, 2))
    .reduce((sum, count) => sum + (Number(count) || 0), 0);

const closestCommit = (git, latest) => {
  const oldestFirst = git.text("rev-list", "--reverse", "--topo-order", latest).split("\n");
  return oldestFirst
    .map((commit) => ({ commit, distance: distanceOf(git, commit) }))
    .reduce((best, next) => (next.distance < best.distance ? next : best)).commit;
};

const recordedCommit = (root) => {
  const file = path.join(root, RECORD);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).commit : "";
};

const startOf = (root, git, latest) => {
  const recorded = recordedCommit(root);
  if (recorded && git.call(["merge-base", "--is-ancestor", recorded, latest]).status === 0) return recorded;
  return closestCommit(git, latest);
};

const decide = (base, ours, theirs) => {
  if (isSame(base, theirs) || isSame(ours, theirs)) return "nothing";
  if (!ours) return base ? "nothing" : "take";
  if (!theirs) return isSame(base, ours) ? "drop" : "keep";
  return isSame(base, ours) ? "take" : "merge";
};

const plan = (base, ours, theirs) =>
  [...new Set([...base.keys(), ...theirs.keys()])]
    .sort()
    .map((file) => ({ file, base: base.get(file), ours: ours.get(file), theirs: theirs.get(file) }))
    .map((entry) => ({ ...entry, action: decide(entry.base, entry.ours, entry.theirs) }))
    .filter(({ action }) => action !== "nothing");

const contentOf = (git, entry) => (entry ? git.bytes("cat-file", "blob", entry.blob) : Buffer.alloc(0));

const write = (root, file, content, mode) => {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
  chmodSync(target, mode === EXECUTABLE ? 0o755 : 0o644);
};

const withAnswersOf = (ours, text) => {
  const [here, there] = [ours, text].map((content) => content.search(RULES));
  return here < 0 || there < 0 ? text : ours.slice(0, here) + text.slice(there);
};

const sidesOf = (git, { file, base, ours, theirs }) => {
  const sides = { ours: contentOf(git, ours), base: contentOf(git, base), theirs: contentOf(git, theirs) };
  if (file !== FACTORY_FILE) return sides;
  const own = sides.ours.toString("utf8");
  return Object.fromEntries(Object.entries(sides).map(([name, content]) => [name, withAnswersOf(own, content.toString("utf8"))]));
};

const mergedContent = (git, entry) => {
  const folder = mkdtempSync(path.join(tmpdir(), "factory-update-"));
  try {
    const files = Object.entries(sidesOf(git, entry)).map(([name, content]) => {
      const file = path.join(folder, name);
      writeFileSync(file, content);
      return file;
    });
    const { status, stdout } = git.call(["merge-file", "-p", "-L", "yours", "-L", "before", "-L", "scaffold", ...files]);
    if (status > MOST_CONFLICTS || status === null) return { content: contentOf(git, entry.ours), isClean: false };
    return { content: stdout, isClean: status === 0 };
  } finally {
    rmSync(folder, { recursive: true });
  }
};

const markConflict = (git, { file, base, ours, theirs }) => {
  const stages = [base, ours, theirs].flatMap((entry, index) => (entry ? [`${entry.mode} ${entry.blob} ${index + 1}\t${file}\n`] : []));
  git.feed(`0 ${"0".repeat(ours.blob.length)}\t${file}\n${stages.join("")}`, "update-index", "--index-info");
};

const carryOut = (root, git, entry) => {
  const { file, action, theirs } = entry;
  if (action === "drop") rmSync(path.join(root, file));
  if (action === "take") write(root, file, contentOf(git, theirs), theirs.mode);
  if (action !== "merge") return true;
  const { content, isClean } = mergedContent(git, entry);
  write(root, file, content, theirs.mode);
  return isClean;
};

const refuseLinks = (entries) => {
  const link = entries.find(({ theirs }) => theirs?.mode === LINK);
  if (link) throw new Error(`${link.file} is a link, which an update does not bring.`);
};

export const takeUpdate = (root, { source, ref }) => {
  const git = gitIn(root);
  if (git.text("status", "--porcelain")) throw new Error("Some changes are not in git yet. Commit them first, so that an update can be taken back.");
  git.bytes("fetch", "--quiet", "--no-tags", source, ref);
  const latest = git.text("rev-parse", "FETCH_HEAD^{commit}");
  const ours = filesOf(git, "HEAD");
  const from = startOf(root, git, latest);
  const chosen = chosenIn(load(git.bytes("cat-file", "blob", ours.get(FACTORY_FILE).blob).toString("utf8")));
  const newest = filesOf(git, latest);
  const entries = plan(asSeenBy(git, filesOf(git, from), chosen, ours), ours, asSeenBy(git, newest, chosen));
  if (entries.every(({ action }) => action === "keep")) return { isCurrent: true, latest, from, changed: [], conflicts: [], kept: [] };
  refuseLinks(entries);
  const branch = `chore/update-factory-${latest.slice(0, 7)}`;
  git.bytes("switch", "--quiet", "--create", branch);
  const named = (action) => entries.filter((entry) => entry.action === action).map(({ file }) => file);
  const conflicts = entries.filter((entry) => !carryOut(root, git, entry));
  writeShelf(root, entriesFrom(readFiles(git, newest, isShelved)));
  writeFileSync(path.join(root, RECORD), `${JSON.stringify({ commit: latest }, null, 2)}\n`);
  git.bytes("add", "--all");
  for (const entry of conflicts) markConflict(git, entry);
  return {
    isCurrent: false,
    latest,
    from,
    branch,
    kept: named("keep"),
    changed: entries.filter(({ action }) => action !== "keep").map(({ file }) => file),
    conflicts: conflicts.map(({ file }) => file),
  };
};
