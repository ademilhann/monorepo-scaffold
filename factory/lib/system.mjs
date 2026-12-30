import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export const isWindows = process.platform === "win32";

const PROGRAM_ENDINGS = isWindows ? [".exe", ".com"] : [""];
const SCRIPT_ENDINGS = isWindows ? ["", ".cmd", ".bat"] : [];
const THROUGH_BASH = 'exec "$@"';
const KEEPER = path.join(import.meta.dirname, "together.ps1");
const STARTER = path.join(import.meta.dirname, "../bin/together.mjs");

const foldersOf = (env) => (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean);

export const kindOf = (command, { env = process.env, programs = PROGRAM_ENDINGS, scripts = SCRIPT_ENDINGS, exists = existsSync } = {}) => {
  if (path.isAbsolute(command)) return programs.some((ending) => command.toLowerCase().endsWith(ending)) ? "program" : "script";
  const isIn = (folder) => (ending) => exists(path.join(folder, `${command}${ending}`));
  for (const folder of foldersOf(env)) {
    if (programs.some(isIn(folder))) return "program";
    if (scripts.some(isIn(folder))) return "script";
  }
  return "";
};

export const isOnPath = (command) => kindOf(command) !== "";

export const startable = (command, args = [], kind = isWindows ? kindOf(command) : "program") =>
  kind === "script" ? ["bash", ["-c", THROUGH_BASH, "bash", command, ...args]] : [command, args];

export const inOwnGroup = isWindows ? { windowsHide: true } : { detached: true };

const groupOf = (pid) => (isWindows ? pid : -pid);

export const isGroupAlive = (pid) => {
  try {
    process.kill(groupOf(pid), 0);
    return true;
  } catch {
    return false;
  }
};

export const stopGroup = (pid, signal) =>
  isWindows ? spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }) : process.kill(-pid, signal);

export const keepTogether = () =>
  new Promise((resolve) => {
    if (!isWindows) return resolve();
    const keeper = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", KEEPER, "-Id", String(process.pid)], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    const goOn = () => {
      keeper.stdout.unref();
      keeper.unref();
      resolve();
    };
    keeper.stdout.once("data", goOn);
    keeper.once("error", goOn);
    keeper.once("exit", goOn);
    return undefined;
  });

export const asGroup = ([command, ...args]) => (isWindows ? [process.execPath, [STARTER, command, ...args]] : [command, args]);
