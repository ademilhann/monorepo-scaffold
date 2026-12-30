import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readRaw } from "./config.mjs";
import { readEnvFile, saveToEnvFile } from "./env-file.mjs";
import { envFolder } from "./local-env.mjs";
import { hostEnvFile } from "./secrets.mjs";

const OWNER_ONLY = 0o600;
const EMPTY = { answers: {}, draft: {}, confirmed: {} };

export const openMemory = (root) => {
  const folder = () => path.join(root, envFolder({ product: { name: "sf", ...readRaw(root).product } }));
  const inFolder = (name) => path.join(folder(), name);
  const read = () => ({ ...EMPTY, ...(existsSync(inFolder("setup.json")) ? JSON.parse(readFileSync(inFolder("setup.json"), "utf8")) : {}) });

  const writeFile = (name, text) => {
    mkdirSync(folder(), { recursive: true });
    const parked = inFolder(`${name}.new`);
    writeFileSync(parked, text, { mode: OWNER_ONLY });
    renameSync(parked, inFolder(name));
  };
  const change = (edit) => writeFile("setup.json", `${JSON.stringify(edit(read()), null, 2)}\n`);

  const hostFile = () => hostEnvFile(readRaw(root).repository?.host);
  const valueIn = (file, name) => readEnvFile(inFolder(file))[name] ?? "";

  return {
    folder,
    file: inFolder,
    read,
    writeFile,
    readFile: (name) => (existsSync(inFolder(name)) ? readFileSync(inFolder(name), "utf8") : ""),
    answer: (step, key, value) =>
      change((known) => ({ ...known, answers: { ...known.answers, [step]: { ...known.answers[step], [key]: value } } })),
    decide: (values) => change((known) => ({ ...known, draft: { ...known.draft, ...values } })),
    forget: (...names) =>
      change((known) => ({ ...known, draft: Object.fromEntries(Object.entries(known.draft).filter(([name]) => !names.includes(name))) })),
    confirm: (name, value = true) => change((known) => ({ ...known, confirmed: { ...known.confirmed, [name]: value } })),
    value: (name) => valueIn("deploy.env", name),
    given: (name) => valueIn(hostFile(), name) || valueIn("deploy.env", name),
    keep: (name, value) => {
      mkdirSync(folder(), { recursive: true });
      saveToEnvFile(inFolder("deploy.env"), name, value, { add: true });
    },
    keepForHost: (name, value) => {
      mkdirSync(folder(), { recursive: true });
      saveToEnvFile(inFolder(hostFile()), name, value, { add: true });
    },
  };
};
