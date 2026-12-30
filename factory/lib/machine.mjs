import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { AGENTS } from "./plugins.mjs";
import { repositoryFrom } from "./repository.mjs";
import { isOnPath, startable } from "./system.mjs";

export const run = (command, args, options = {}) => {
  const { status, stdout, stderr } = spawnSync(...startable(command, args), { encoding: "utf8", ...options });
  return { ok: status === 0, text: (stdout ?? "").trim(), problem: (stderr ?? "").trim() };
};

export const agentToolsIn = ({ env, home, has }) => {
  const traces = AGENTS.map(({ name, traces: found }) => [name, found]);
  const running = traces.filter(([, { inside }]) => inside.some((name) => env[name]));
  const installed = traces.filter(([, { command }]) => has(command));
  const used = traces.filter(([, trace]) => existsSync(path.join(home, trace.home)));
  return [...running, ...installed, ...used].slice(0, 1).map(([tool]) => tool);
};

export const readMachine = (root) => ({
  repository: repositoryFrom(run("git", ["-C", root, "remote", "get-url", "origin"]).text),
  login: isOnPath("gh") ? run("gh", ["api", "user", "--jq", ".login"]).text : "",
  agentTools: agentToolsIn({ env: process.env, home: homedir(), has: isOnPath }),
  clusters: isOnPath("doctl")
    ? run("doctl", ["kubernetes", "cluster", "list", "--format", "Name", "--no-header"]).text.split("\n").filter(Boolean)
    : [],
});
