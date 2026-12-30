import { homedir } from "node:os";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const OWNER_ONLY = 0o600;
const PAIR = /^([A-Za-z_]\w*)=(.*)$/;

export const homePath = (answer) => answer.replace(/^~(?=\/)/, homedir());

const unquoted = (value) => value.replace(/^(["'])(.*)\1$/, "$2");

export const readEnvFile = (file) =>
  existsSync(file)
    ? Object.fromEntries(
        readFileSync(file, "utf8")
          .split("\n")
          .map((line) => PAIR.exec(line))
          .filter(Boolean)
          .map(([, name, value]) => [name, unquoted(value)]),
      )
    : {};

export const saveToEnvFile = (file, name, value, { add = false } = {}) => {
  const lines = existsSync(file) ? readFileSync(file, "utf8").split("\n") : [""];
  const at = lines.findIndex((line) => line.startsWith(`${name}=`));
  if (at < 0 && !add) return false;
  if (at < 0) lines.splice(lines.at(-1) === "" ? -1 : lines.length, 0, `${name}=${value}`);
  else lines[at] = `${name}=${value}`;
  writeFileSync(file, lines.join("\n"), { mode: OWNER_ONLY });
  return true;
};
