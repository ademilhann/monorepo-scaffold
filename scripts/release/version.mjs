import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadConfig } from "../../factory/lib/config.mjs";

const REPOSITORY = path.resolve(import.meta.dirname, "../..");
const VERSION = /^\d+\.\d+\.\d+$/;
const POM_VERSION = /^( {4}<version>)([^<]+)(<\/version>)$/m;

const jsonField = (file, keys) => ({
  read: () => keys.reduce((node, key) => node?.[key], JSON.parse(readFileSync(file, "utf8"))),
  write: (value) => {
    const document = JSON.parse(readFileSync(file, "utf8"));
    const parent = keys.slice(0, -1).reduce((node, key) => node[key], document);
    parent[keys.at(-1)] = value;
    writeFileSync(file, `${JSON.stringify(document, null, 2)}\n`);
  },
});

const pomField = (file) => ({
  read: () => readFileSync(file, "utf8").match(POM_VERSION)?.[2],
  write: (value) => writeFileSync(file, readFileSync(file, "utf8").replace(POM_VERSION, `$1${value}$3`)),
});

const textField = (file) => ({
  read: () => readFileSync(file, "utf8").trim(),
  write: (value) => writeFileSync(file, `${value}\n`),
});

const versionField = (root, unit) => {
  const file = path.join(root, unit.path, unit.version.file);
  switch (unit.version.type) {
    case "maven":
      return pomField(file);
    case "npm":
      return jsonField(file, [unit.version.key ?? "version"]);
    case "expo":
      return jsonField(file, ["expo", "version"]);
    default:
      return textField(file);
  }
};

const otaField = (root, unit) => jsonField(path.join(root, unit.path, unit.version.ota_file), ["otaVersion"]);

export const nextVersion = (current, level) => {
  if (!VERSION.test(current ?? "")) throw new Error(`"${current}" is not a major.minor.patch version`);
  const [major, minor, patch] = current.split(".").map(Number);
  switch (level) {
    case "major":
      return `${major + 1}.0.0`;
    case "minor":
      return `${major}.${minor + 1}.0`;
    case "patch":
      return `${major}.${minor}.${patch + 1}`;
    default:
      throw new Error(`unknown bump level "${level}"`);
  }
};

export const readVersion = (root, unit) => {
  const version = versionField(root, unit).read();
  if (!VERSION.test(version ?? "")) throw new Error(`${unit.name}: "${version}" is not a major.minor.patch version`);
  return version;
};

const bumpOta = (root, unit) => {
  if (unit.version.type !== "expo") throw new Error(`${unit.name} has no over-the-air counter`);
  const counter = otaField(root, unit);
  counter.write(counter.read() + 1);
  return `${readVersion(root, unit)}.${counter.read()}`;
};

export const bumpVersion = (root, unit, level) => {
  if (level === "ota") return bumpOta(root, unit);
  const next = nextVersion(readVersion(root, unit), level);
  versionField(root, unit).write(next);
  if (unit.version.type === "expo") otaField(root, unit).write(0);
  return next;
};

const main = ([command, name, level]) => {
  const unit = loadConfig(REPOSITORY).units.find((candidate) => candidate.name === name);
  if (!unit) throw new Error(`"${name}" is not a unit of factory.yml`);
  const root = process.env.VERSION_ROOT ?? REPOSITORY;
  if (command === "current") return readVersion(root, unit);
  if (command === "bump") return bumpVersion(root, unit, level);
  throw new Error("usage: version.mjs current <unit> | bump <unit> patch|minor|major|ota");
};

if (process.argv[1] === import.meta.filename) {
  try {
    console.log(main(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
