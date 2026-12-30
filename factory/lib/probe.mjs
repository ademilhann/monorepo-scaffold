import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { startable } from "./system.mjs";

const TIMEOUT = 20_000;
const LARGEST = 32 * 1024 * 1024;
const execute = promisify(execFile);

export const probe = async (command, args, options = {}) => {
  try {
    const { stdout } = await execute(...startable(command, args), { timeout: TIMEOUT, maxBuffer: LARGEST, ...options });
    return { ok: true, text: stdout.trimEnd(), problem: "" };
  } catch (error) {
    return { ok: false, text: (error.stdout ?? "").trimEnd(), problem: (error.stderr || error.message).trim() };
  }
};

export const linesOf = ({ ok, text }) => (ok ? text.split("\n").filter(Boolean) : []);
