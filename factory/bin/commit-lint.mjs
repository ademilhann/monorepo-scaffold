import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadConfig } from "../lib/config.mjs";
import { problemsOfMessage } from "../lib/commit-lint.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const BOT = /\[bot\]@users\.noreply\.github\.com$/;

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

const messagesToCheck = ([mode, file]) => {
  if (mode === "--file") return [readFileSync(file, "utf8")];
  if (mode !== "--commits") throw new Error("usage: commit-lint.mjs --file <message> | --commits < shas");
  return readFileSync(0, "utf8")
    .split("\n")
    .filter(Boolean)
    .filter((sha) => !BOT.test(git("show", "--no-patch", "--format=%ae", sha).trim()))
    .map((sha) => git("show", "--no-patch", "--format=%B", sha));
};

try {
  const config = loadConfig(root);
  for (const message of messagesToCheck(process.argv.slice(2))) {
    for (const problem of problemsOfMessage(message, config)) {
      console.error(`"${message.split("\n")[0]}": ${problem}`);
      process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
