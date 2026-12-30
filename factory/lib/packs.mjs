import { spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "../vendor/js-yaml.mjs";
import { flow } from "./flow.mjs";

const OWN_SKILLS = fileURLToPath(new URL("../skills", import.meta.url));
const SKILL = "SKILL.md";
const MANIFEST = "plugin.yml";
const NAME = /^[a-z][a-z0-9_]*$/;
export const EVERY_PRODUCT = "all";
const COPIED = "local";
const USUAL_FOLDER = "skills";
const TESTS_OF_A_SKILL = "evals";
const DOWNLOAD_TIME = 60_000;
const PASSWORD = /^\w+:\/\/[^/@]*:[^/@]*@|^https?:\/\/[^/@]+@/;

export const ownSkills = () => skillsIn(OWN_SKILLS);

export const skillsIn = (folder) =>
  existsSync(folder) ? readdirSync(folder).filter((name) => existsSync(path.join(folder, name, SKILL))).sort() : [];

const linksIn = (folder) => readdirSync(folder, { recursive: true }).filter((file) => lstatSync(path.join(folder, file)).isSymbolicLink()).map((file) => file.split(path.sep).join("/"));

const SERVER = /^[a-z][a-z0-9-]*$/;

const serverProblems = (servers) =>
  Object.entries(servers).flatMap(([name, { command, args = [] }]) => [
    ...(SERVER.test(name) ? [] : [`server "${name}": the name must be lower case letters, digits and dashes`]),
    ...(command ? [] : [`server "${name}" needs a command`]),
    ...(Array.isArray(args) ? [] : [`server "${name}": args must be a list`]),
  ]);

const fitProblems = (fits) =>
  fits === undefined || fits === EVERY_PRODUCT || (Array.isArray(fits) && fits.length > 0) ? [] : [`fits must be ${EVERY_PRODUCT} or a list of stacks, like [react]`];

export const packProblems = ({ folder, start, servers = {}, fits }) => {
  const place = path.join(folder, "skills");
  const skills = skillsIn(place);
  const own = ownSkills();
  if (skills.length === 0) return [`skills holds no folder with a ${SKILL}`];
  return [
    ...skills.filter((name) => own.includes(name)).map((name) => `the factory has a skill "${name}" already`),
    ...(start && !skills.includes(start) ? [`start names "${start}", which is not in skills`] : []),
    ...linksIn(place).map((file) => `skills/${file} is a link; copy the file itself`),
    ...serverProblems(servers),
    ...fitProblems(fits),
  ];
};

const sharedBy = (packs, what, namesIn) =>
  packs.flatMap((pack, index) =>
    packs.slice(index + 1).flatMap((other) =>
      namesIn(pack)
        .filter((name) => namesIn(other).includes(name))
        .map((name) => `the packs "${pack.name}" and "${other.name}" both have the ${what} "${name}"`),
    ),
  );

export const clashesOf = (packs) => [
  ...sharedBy(packs, "skill", ({ folder }) => skillsIn(path.join(folder, "skills"))),
  ...sharedBy(packs, "server", ({ servers = {} }) => Object.keys(servers)),
];

const LICENSES = ["LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING"];

const git = (folder, ...args) => {
  const { status, stdout, stderr } = spawnSync("git", ["-C", folder, ...args], { encoding: "utf8", timeout: DOWNLOAD_TIME, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  if (status !== 0) throw new Error(`git ${args[0]}: ${stderr?.trim().split("\n")[0] || "no answer within a minute"}`);
  return stdout.trim();
};

export const nameFrom = (address) =>
  path.basename(address.replace(/\/+$/, ""), ".git").toLowerCase().replace(/[^a-z0-9]+/g, "_");

const withoutHistory = (file) => ![".git", "node_modules"].includes(path.basename(file));

const isPlainFolder = (from) => existsSync(from) && lstatSync(from).isDirectory() && !existsSync(path.join(from, ".git")) && !existsSync(path.join(from, "HEAD"));

const download = (place, { from, ref }) => {
  git(place, "init", "--quiet");
  git(place, "fetch", "--quiet", "--depth", "1", "--", from, ref || "HEAD");
  git(place, "checkout", "--quiet", "FETCH_HEAD");
  return { ref: ref || "HEAD", commit: git(place, "rev-parse", "HEAD") };
};

const copy = (place, { from }) => {
  cpSync(from, place, { recursive: true, verbatimSymlinks: true, filter: withoutHistory });
  return {};
};

export const openOrigin = ({ from, ref, isCopied = isPlainFolder(from) }) => {
  if (PASSWORD.test(from)) throw new Error("Leave the user name and the password out of the address: it is written into this repository. Use the ssh address, or sign git in first.");
  const place = mkdtempSync(path.join(tmpdir(), "skill-pack-"));
  const close = () => rmSync(place, { recursive: true, force: true });
  try {
    const version = (isCopied ? copy : download)(place, { from, ref });
    return { place, close, source: { address: isCopied ? COPIED : from, ...version } };
  } catch (error) {
    close();
    throw error;
  }
};

export const manifestOf = (folder) => {
  const file = path.join(folder, MANIFEST);
  return existsSync(file) ? load(readFileSync(file, "utf8")) : {};
};

const refuseAnother = ({ kind, source }, name, address) => {
  if (kind && source?.address !== address) throw new Error(`The pack "${name}" is ${source ? `from ${source.address}` : "one of your own"}. Give this one another name with PACK=…`);
};

const manifestText = ({ name, title = name, help, fits, start, servers, own }, source) =>
  `${Object.entries({ contract: 1, kind: "pack", name, title, ...(help && { help }), ...(fits && { fits }), ...(start && { start }), ...(own && { own }) })
    .map(([key, value]) => `${key}: ${flow(value)}`)
    .join("\n")}\n\nsource:\n${Object.entries(source)
    .map(([key, value]) => `  ${key}: ${flow(value)}`)
    .join("\n")}\n${servers ? `\nservers:\n${Object.entries(servers).map(([key, value]) => `  ${key}: ${flow(value)}\n`).join("")}` : ""}`;

const skillFolder = (origin, { from, folder }) => {
  const skills = path.join(origin, folder);
  if (path.relative(origin, skills).startsWith("..") || !existsSync(skills)) {
    throw new Error(`${from} has no folder "${folder}". Name the one that holds the skills with SKILLS=…`);
  }
  return skills;
};

const startOf = (built, { name, start }) =>
  [start, `using-${name.replaceAll("_", "-")}`].find((skill) => skill && existsSync(path.join(built, "skills", skill, SKILL)));

const copySkills = (skills, target, { name, only }) => {
  const isOneSkill = existsSync(path.join(skills, SKILL));
  const wanted = isOneSkill ? [[skills, name.replaceAll("_", "-")]] : (only ?? readdirSync(skills)).map((skill) => [path.join(skills, skill), skill]);
  for (const [from, skill] of wanted) {
    if (!existsSync(from)) throw new Error(`There is no skill "${skill}" in it; there are ${skillsIn(skills).join(", ")}`);
    cpSync(from, path.join(target, skill), { recursive: true, verbatimSymlinks: true, filter: (file) => withoutHistory(file) && path.relative(from, file) !== TESTS_OF_A_SKILL });
  }
  return isOneSkill;
};

const build = (built, { place, source }, { name, folder, only, isOwn }, known) => {
  const skills = skillFolder(place, { from: source.address, folder });
  const oneSkill = path.relative(place, skills) === "" ? name : path.basename(skills);
  const isOneSkill = copySkills(skills, path.join(built, "skills"), { name: oneSkill, only });
  const home = isOneSkill && LICENSES.some((file) => existsSync(path.join(skills, file))) ? skills : place;
  const licenses = LICENSES.filter((file) => existsSync(path.join(home, file)));
  for (const file of licenses) cpSync(path.join(home, file), path.join(built, file));
  const start = startOf(built, { name, start: known.start });
  const problems = packProblems({ folder: built, start });
  if (problems.length > 0) throw new Error(problems.join("\n"));
  writeFileSync(path.join(built, MANIFEST), manifestText({ own: isOwn, ...known, name, start }, { ...source, folder, ...(only && { only }) }));
  return licenses.length > 0;
};

export const takePack = (root, wanted, origin = openOrigin(wanted)) => {
  const { from, name = nameFrom(from), isOwn = false } = wanted;
  const built = mkdtempSync(path.join(tmpdir(), "skill-pack-"));
  try {
    if (!NAME.test(name)) throw new Error(`"${name}" cannot be the name of a pack: lower case letters, digits and underscores. Choose one with PACK=…`);
    const target = path.join(root, "factory/plugins/packs", name);
    const known = manifestOf(target);
    refuseAnother(known, name, origin.source.address);
    const { folder = known.source?.folder ?? USUAL_FOLDER, only = known.source?.only } = wanted;
    const hasLicense = build(built, origin, { name, folder, only, isOwn }, known);
    rmSync(target, { recursive: true, force: true });
    cpSync(built, target, { recursive: true });
    return { name, commit: origin.source.commit ?? "", hasLicense, skills: skillsIn(path.join(target, "skills")) };
  } finally {
    rmSync(built, { recursive: true, force: true });
    origin.close();
  }
};
