import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { manifestOf, nameFrom, openOrigin, ownSkills, skillsIn, takePack } from "./packs.mjs";
import { readPacks } from "./plugins.mjs";

const SKILL = "SKILL.md";
const SKILL_NAME = /^[A-Za-z0-9][\w.-]*$/;
const DEEPEST = 6;
const USUAL_FOLDER = "skills";
const PLACE_IN_WEB = /^(https:\/\/[^/]+\/.+?)(?:\/-)?\/(?:tree|blob)\/([^/]+)(?:\/(.+?))?\/?$/;
const ON_GITHUB = /^[\w.-]+\/[\w.-]+$/;
const GIT_ADDRESS = /^(https:\/\/|ssh:\/\/|[\w.-]+@[\w.-]+:)\S+$/;
const PROGRAM = /\.(sh|bash|py|js|cjs|mjs|ts|rb|pl|ps1)$/;
const RUNS_AT_ONCE = /!`[^`\n]+`/;
const ANY_RUN = 0o111;
const FEW = 5;

const HOME = /^~(?=[\\/]|$)/;
const homeOf = (text) => (HOME.test(text) ? path.join(homedir(), text.slice(1)) : text);

const isFolder = (place) => existsSync(place) && statSync(place).isDirectory();

export const originOf = (text) => {
  const typed = text.trim().replace(/\/+$/, "");
  const place = path.resolve(homeOf(typed));
  if ((/^[.~]/.test(typed) || path.isAbsolute(typed)) && isFolder(place)) return { from: place, isCopied: true };
  const [, from, ref, inside = ""] = PLACE_IN_WEB.exec(typed) ?? [];
  if (from) return { from, ref, folder: inside.replace(/(^|\/)SKILL\.md$/, "") || undefined };
  if (ON_GITHUB.test(typed)) return { from: `https://github.com/${typed}` };
  if (GIT_ADDRESS.test(typed)) return { from: typed };
  throw new Error("Type a Git address, owner/name for GitHub, or a folder that starts with ./, ~/ or /");
};

const skillFoldersBelow = (root, folder = "", depth = 0) => {
  if (existsSync(path.join(root, folder, SKILL))) return [folder];
  if (depth === DEEPEST) return [];
  return readdirSync(path.join(root, folder), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && ![".git", "node_modules"].includes(entry.name))
    .flatMap((entry) => skillFoldersBelow(root, path.posix.join(folder, entry.name), depth + 1));
};

const likeliest = (found) => {
  const counts = new Map();
  for (const folder of found.map((skill) => path.posix.dirname(skill))) counts.set(folder, (counts.get(folder) ?? 0) + 1);
  if (counts.has(USUAL_FOLDER)) return USUAL_FOLDER;
  return [...counts].sort(([one, few], [other, many]) => many - few || one.length - other.length)[0][0];
};

const folderIn = (place, wanted) => {
  if (wanted && !isFolder(path.join(place, wanted))) throw new Error(`There is no folder "${wanted}" in it.`);
  const found = skillFoldersBelow(place, wanted);
  if (found.length === 0) throw new Error(`No skill is in there: a skill is a folder with a ${SKILL}.`);
  return found.length === 1 && [wanted, ""].includes(found[0]) ? found[0] || "." : likeliest(found);
};

const looked = new Map();

export const lookAt = (text) => {
  const known = looked.get(text);
  if (known && existsSync(known.origin.place)) return known;
  const wanted = originOf(text);
  const origin = openOrigin(wanted);
  try {
    const folder = folderIn(origin.place, wanted.folder);
    const here = path.join(origin.place, folder);
    const isOne = existsSync(path.join(here, SKILL));
    const look = { wanted: { ...wanted, folder }, origin, skills: isOne ? [] : skillsIn(here).filter((name) => SKILL_NAME.test(name)) };
    looked.set(text, look);
    return look;
  } catch (error) {
    origin.close();
    throw error;
  }
};

const problemAt = (text) => {
  if (!text) return "";
  try {
    lookAt(text);
    return "";
  } catch ({ message }) {
    return message;
  }
};

const programsIn = (folder) =>
  readdirSync(folder, { recursive: true })
    .map((file) => path.join(folder, String(file)))
    .filter((file) => statSync(file).isFile())
    .filter((file) => PROGRAM.test(file) || statSync(file).mode & ANY_RUN || (path.basename(file) === SKILL && RUNS_AT_ONCE.test(readFileSync(file, "utf8"))));

const generalName = (from) => (path.basename(from) === USUAL_FOLDER ? path.dirname(from) : from);

const nameOf = (root, { from }, address, taken) => {
  const base = nameFrom(generalName(from)).replace(/^[^a-z]+/, "") || "own";
  const isFree = (name) => {
    const { kind, source } = manifestOf(path.join(root, "factory/plugins/packs", name));
    return !taken.includes(name) && (!kind || source?.address === address);
  };
  const names = [base, ...Array.from({ length: 98 }, (_, index) => `${base}_${index + 2}`)];
  return names.find(isFree);
};

const sayWhatCame = (prompt, root, { name, skills, hasLicense }) => {
  const place = `factory/plugins/packs/${name}`;
  prompt.done(`${skills.length === 1 ? `${skills[0]} is` : `${skills.length} skills are`} in ${place}`);
  const programs = programsIn(path.join(root, place, "skills"));
  if (!hasLicense) prompt.tell("It has no license file, so ask its author whether you may copy it.");
  if (programs.length > 0) prompt.tell(`${programs.length} of its files can run something on your machine, like ${path.relative(path.join(root, place), programs[0]).split(path.sep).join("/")}.`);
  prompt.tell(`Your agents will follow these texts, so read them before you commit.`);
};

const askWhich = async (prompt, { wanted, skills }, isTaken) => {
  if (skills.length === 0) return undefined;
  const free = skills.filter((name) => !isTaken(name));
  const same = skills.filter(isTaken);
  if (same.length > 0) prompt.tell(`Left out, because your agents have a skill of that name: ${same.join(", ")}`);
  if (free.length === 0) return [];
  const marked = free.length <= FEW ? free : [];
  return prompt.chooseMany(`Skills to take from ${nameFrom(generalName(wanted.from))}`, free.map((name) => ({ value: name, label: name })), marked, {
    help: "Each one costs your agents a little attention in every session, so take what you need.",
  });
};

export const askOwnSkills = async (prompt, root, chosen) => {
  const taken = [];
  const isTaken = (skill) =>
    [...ownSkills(), ...readPacks().filter(({ name }) => chosen.includes(name) || taken.includes(name)).flatMap(({ folder }) => skillsIn(path.join(folder, "skills")))].includes(skill);
  for (let turn = 1; ; turn += 1) {
    const text = await prompt.ask(turn === 1 ? "Where your skills are" : `Where more of them are (${turn})`, {
      check: problemAt,
      help: "A Git address, owner/name for GitHub, or a folder on this machine like ~/skills. The skills are copied into this repository, so everybody gets the same ones. Empty goes on.",
    });
    if (!text) return taken;
    const look = lookAt(text);
    const only = await askWhich(prompt, look, isTaken);
    if (only?.length === 0) {
      prompt.tell("Nothing was taken from there.");
      continue;
    }
    const pack = takePack(root, { ...look.wanted, isOwn: true, only, name: nameOf(root, look.wanted, look.origin.source.address, taken) }, look.origin);
    taken.push(pack.name);
    sayWhatCame(prompt, root, pack);
  }
};

