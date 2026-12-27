import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { loadConfig, readRaw } from "./config.mjs";
import { isInstalled } from "./github-app.mjs";
import { rulesetOf } from "./github-setup.mjs";
import { isInitialised } from "./setup.mjs";

const TIMEOUT = 20_000;
const LARGEST = 32 * 1024 * 1024;
const DEPENDENCIES = {
  node: "node_modules",
  react: "node_modules",
  expo: "node_modules",
  python: ".venv",
  ai: "ui/node_modules",
  requests: "ui/node_modules",
};
const NEEDS_UPGRADE = /upgrade to|make this repository public/i;
const execute = promisify(execFile);

export const probe = async (command, args, options = {}) => {
  try {
    const { stdout } = await execute(command, args, { timeout: TIMEOUT, maxBuffer: LARGEST, ...options });
    return { ok: true, text: stdout.trimEnd(), problem: "" };
  } catch (error) {
    return { ok: false, text: (error.stdout ?? "").trimEnd(), problem: (error.stderr || error.message).trim() };
  }
};

const linesOf = ({ ok, text }) => (ok ? text.split("\n").filter(Boolean) : []);

export const toolsFrom = (table) =>
  table
    .split("\n")
    .map((line) => line.split("\t"))
    .filter(([state]) => ["ok", "note", "fail"].includes(state))
    .map(([state, id, text, fix]) => ({ state, id, text, fix }));

const readTools = async (root) => toolsFrom((await probe("bash", ["scripts/env/doctor.sh", "--table"], { cwd: root })).text);

const readGit = async (root) => {
  const git = (...args) => probe("git", ["-C", root, ...args]);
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

const NOT_SIGNED_IN = { login: "", problem: "", hasWorkflowRight: false, isThere: false, secrets: new Set(), labels: new Set() };

export const signInFrom = ({ ok, text, problem }) => {
  const [head, body = ""] = text.split(/\r?\n\r?\n/, 2);
  if (!ok) return { login: "", problem: /connect|resolve|timed? ?out|ENOENT/i.test(problem) ? problem.split("\n")[0] : "" };
  const scopes = /^x-oauth-scopes: *(.*)$/im.exec(head)?.[1].trim();
  return { login: JSON.parse(body).login, problem: "", hasWorkflowRight: !scopes || scopes.split(/, */).includes("workflow") };
};

const readGithub = async (config) => {
  const signIn = signInFrom(await probe("gh", ["api", "--include", "user"]));
  if (!signIn.login) return { ...NOT_SIGNED_IN, ...signIn };
  const repository = `repos/${config.repository.owner}/${config.repository.name}`;
  const list = (place, filter) => probe("gh", ["api", `${repository}${place}`, "--jq", filter]);
  const [there, secrets, labels, rules, environment] = await Promise.all([
    list("", "[.private, .permissions.admin] | @csv"),
    list("/actions/secrets?per_page=100", ".secrets[].name"),
    list("/labels?per_page=100", ".[].name"),
    list("/rulesets", ".[].name"),
    list(`/environments/${config.ci.deploy.environment}`, ".name"),
  ]);
  return {
    ...signIn,
    isThere: there.ok,
    isPrivate: there.text.startsWith("true"),
    secrets: new Set(linesOf(secrets)),
    labels: new Set(linesOf(labels)),
    hasRules: linesOf(rules).includes(rulesetOf(config).name),
    areRulesPaid: !rules.ok && NEEDS_UPGRADE.test(rules.problem),
    hasEnvironment: environment.ok,
  };
};

const readBot = async (config, memory) => {
  const { bot } = memory.read().confirmed;
  const key = memory.readFile("release-bot.pem");
  if (!bot || !key) return { id: "", slug: "", isInstalled: false };
  return { ...bot, isInstalled: await isInstalled(bot.id, key, `${config.repository.owner}/${config.repository.name}`) };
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
  const [tools, git, github, bot, cluster, hosts] = await Promise.all([
    readTools(root),
    readGit(root),
    readGithub(config),
    readBot(config, memory),
    readCluster(config),
    readHosts(config),
  ]);
  return {
    root, memory, draft, confirmed, isCreated: true, raw: readRaw(root), config, tools, git, github, bot, cluster, hosts,
    mobile: readMobile(root, config),
    uninstalled: missingDependencies(root, config),
    hasLicense: existsSync(path.join(root, "LICENSE")),
  };
};
