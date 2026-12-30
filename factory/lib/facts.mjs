import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadConfig, readRaw } from "./config.mjs";
import { hostSetupOf } from "./host-setups.mjs";
import { linesOf, probe } from "./probe.mjs";
import { isInitialised } from "./setup.mjs";

const DEPENDENCIES = {
  node: "node_modules",
  react: "node_modules",
  expo: "node_modules",
  python: ".venv",
  ai: "ui/node_modules",
  requests: "ui/node_modules",
};

export const toolsFrom = (table) =>
  table
    .split("\n")
    .map((line) => line.split("\t"))
    .filter(([state]) => ["ok", "note", "fail"].includes(state))
    .map(([state, id, text, fix]) => ({ state, id, text, fix }));

const readTools = async (root) => toolsFrom((await probe("bash", ["scripts/env/doctor.sh", "--table"], { cwd: root })).text);

const readGit = async (root, env) => {
  const git = (...args) => probe("git", ["-C", root, ...args], { env: { ...process.env, ...env } });
  const [head, branch, saved, hooks, remote] = await Promise.all([
    git("rev-parse", "HEAD"),
    git("symbolic-ref", "--short", "HEAD"),
    git("show", "HEAD:factory.yml"),
    git("config", "core.hooksPath"),
    git("remote", "get-url", "origin"),
  ]);
  const pushed = remote.ok && branch.ok ? await git("ls-remote", "origin", `refs/heads/${branch.text}`) : { ok: false, text: "" };
  return {
    isRepository: branch.ok,
    head: head.ok ? head.text : "",
    branch: branch.text,
    hasSavedFactory: saved.ok && saved.text === readFileSync(path.join(root, "factory.yml"), "utf8").trimEnd(),
    hasHooks: hooks.text === ".githooks",
    remote: remote.ok ? remote.text : "",
    pushedHead: pushed.text.split(/\s/)[0],
  };
};

const readCluster = async (config) => {
  const spaces = Object.values(config.targets).filter((target) => target.provider === "kubernetes").map((target) => target.namespace ?? "default");
  if (spaces.length === 0) return { context: "", isReached: false, spaces: new Set() };
  const [context, found] = await Promise.all([
    probe("kubectl", ["config", "current-context"]),
    probe("kubectl", ["get", "namespaces", "--request-timeout=8s", "-o", 'jsonpath={range .items[*]}{.metadata.name}{"\\n"}{end}']),
  ]);
  return { context: context.ok ? context.text : "", isReached: found.ok, spaces: new Set(linesOf(found)) };
};

const isKnownHost = async (host) => {
  try {
    await lookup(host);
    return true;
  } catch {
    return false;
  }
};

const readHosts = async (config) => {
  const hosts = config.units.filter((unit) => unit.provider === "kubernetes" && unit.url).map((unit) => new URL(unit.url).hostname);
  const known = await Promise.all(hosts.map(isKnownHost));
  return hosts.map((host, index) => ({ host, isKnown: known[index] }));
};

const readMobile = (root, config) =>
  Object.fromEntries(
    config.projects
      .filter((project) => project.stack === "expo" && existsSync(path.join(root, project.path, "app.json")))
      .map((project) => {
        const { expo } = JSON.parse(readFileSync(path.join(root, project.path, "app.json"), "utf8"));
        return [project.name, { isLinked: Boolean(expo.extra?.eas?.projectId), hasUpdates: Boolean(expo.updates?.url) }];
      }),
  );

export const fingerprintOf = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

const missingDependencies = (root, config) =>
  config.projects
    .filter((project) => DEPENDENCIES[project.stack] && !existsSync(path.join(root, project.path, DEPENDENCIES[project.stack])))
    .map((project) => project.name);

export const readFacts = async (root, memory) => {
  const { draft, confirmed } = memory.read();
  if (!isInitialised(root)) return { root, memory, draft, confirmed, isCreated: false, raw: readRaw(root), tools: await readTools(root) };
  const config = loadConfig(root);
  const [tools, git, host, cluster, hosts] = await Promise.all([
    readTools(root),
    readGit(root, hostSetupOf(config).gitEnvironment(config, memory)),
    hostSetupOf(config).read(config, memory),
    readCluster(config),
    readHosts(config),
  ]);
  return {
    root, memory, draft, confirmed, isCreated: true, raw: readRaw(root), config, tools, git, host, bot: host.bot, cluster, hosts,
    mobile: readMobile(root, config),
    uninstalled: missingDependencies(root, config),
    hasLicense: existsSync(path.join(root, "LICENSE")),
  };
};
