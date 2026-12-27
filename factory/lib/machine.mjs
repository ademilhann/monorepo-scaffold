import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const GITHUB_REMOTE = /github\.com[:/]([^/]+)\/([^/\s]+?)(?:\.git)?$/;
const SCAFFOLD = "monorepo-scaffold";
const AGENT_TRACES = {
  claude: { command: "claude", home: ".claude", inside: ["CLAUDECODE"] },
  codex: { command: "codex", home: ".codex", inside: ["CODEX_SANDBOX", "CODEX_THREAD_ID"] },
  cursor: { command: "cursor-agent", home: ".cursor", inside: ["CURSOR_AGENT", "CURSOR_TRACE_ID"] },
};

export const run = (command, args, options = {}) => {
  const { status, stdout, stderr } = spawnSync(command, args, { encoding: "utf8", ...options });
  return { ok: status === 0, text: (stdout ?? "").trim(), problem: (stderr ?? "").trim() };
};

const isOnPath = (command) =>
  (process.env.PATH ?? "").split(path.delimiter).some((folder) => existsSync(path.join(folder, command)));

export const repositoryFrom = (remote) => {
  const [, owner, name] = GITHUB_REMOTE.exec(remote) ?? [];
  return name && name !== SCAFFOLD ? { owner, name } : { owner: "", name: "" };
};

export const agentToolsIn = ({ env, home, has }) => {
  const traces = Object.entries(AGENT_TRACES);
  const running = traces.filter(([, { inside }]) => inside.some((name) => env[name]));
  if (running.length > 0) return running.map(([tool]) => tool);
  return traces
    .filter(([, trace]) => has(trace.command) || existsSync(path.join(home, trace.home)))
    .map(([tool]) => tool);
};

export const readMachine = (root) => ({
  repository: repositoryFrom(run("git", ["-C", root, "remote", "get-url", "origin"]).text),
  login: isOnPath("gh") ? run("gh", ["api", "user", "--jq", ".login"]).text : "",
  agentTools: agentToolsIn({ env: process.env, home: homedir(), has: isOnPath }),
  clusters: isOnPath("doctl")
    ? run("doctl", ["kubernetes", "cluster", "list", "--format", "Name", "--no-header"]).text.split("\n").filter(Boolean)
    : [],
});
