import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { isWindows } from "./system.mjs";

export const SHELF = "factory/shelf.json.gz";
const ANY_RUN = 0o111;
const SHEBANG = Buffer.from("#!");
const LEFT_BEHIND = new Set(["node_modules", "dist", "target", ".venv", "__pycache__", ".expo", "ios", "android", "report", ".DS_Store"]);

export const startsAsProgram = (file) => readFileSync(file).subarray(0, 2).equals(SHEBANG);
const isRun = (file) => Boolean(statSync(file).mode & ANY_RUN) || (isWindows && startsAsProgram(file));
const isBinary = (bytes) => bytes.includes(0);

export const isBelow = (file, place) => file === place || file.startsWith(`${place}/`);

export const filesBelow = (root, place) => {
  const start = path.join(root, place);
  if (!existsSync(start)) return [];
  if (!statSync(start).isDirectory()) return [place];
  return readdirSync(start, { withFileTypes: true })
    .filter(({ name }) => !LEFT_BEHIND.has(name))
    .flatMap((entry) => (entry.isDirectory() ? filesBelow(root, `${place}/${entry.name}`) : entry.isFile() ? [`${place}/${entry.name}`] : []));
};

const entryOf = (bytes, run) => ({ ...(isBinary(bytes) ? { bytes: bytes.toString("base64") } : { text: bytes.toString("utf8") }), ...(run && { run }) });

export const contentOf = ({ text, bytes }) => (text === undefined ? Buffer.from(bytes, "base64") : Buffer.from(text));

export const entriesFrom = (files) => Object.fromEntries(files.map(({ file, bytes, run }) => [file, entryOf(bytes, run)]));

export const entriesIn = (root, places) => entriesFrom(places.flatMap((place) => filesBelow(root, place)).map((file) => ({ file, bytes: readFileSync(path.join(root, file)), run: isRun(path.join(root, file)) })));

const known = new Map();

export const hasShelf = (root) => existsSync(path.join(root, SHELF));

export const readShelf = (root) => {
  if (!hasShelf(root)) return {};
  const file = path.join(root, SHELF);
  const { mtimeMs, size } = statSync(file);
  const before = known.get(file);
  if (before?.mtimeMs === mtimeMs && before.size === size) return before.entries;
  const entries = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8"));
  known.set(file, { mtimeMs, size, entries });
  return entries;
};

export const writeShelf = (root, entries) => {
  const sorted = Object.fromEntries(Object.entries(entries).sort(([one], [other]) => (one < other ? -1 : 1)));
  writeFileSync(path.join(root, SHELF), gzipSync(JSON.stringify(sorted), { level: 9 }));
};

export const putBack = (root, file, entry) => {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, contentOf(entry));
  chmodSync(target, entry.run ? 0o755 : 0o644);
};

export const isUntouched = (root, file, entry) => Boolean(entry) && readFileSync(path.join(root, file)).equals(contentOf(entry));

export const removeFile = (root, file) => {
  rmSync(path.join(root, file), { force: true });
  for (let folder = path.dirname(file); folder !== "." && existsSync(path.join(root, folder)) && readdirSync(path.join(root, folder)).length === 0; folder = path.dirname(folder)) {
    rmdirSync(path.join(root, folder));
  }
};
