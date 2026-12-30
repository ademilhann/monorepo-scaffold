import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { load } from "../vendor/js-yaml.mjs";
import { allowedTools, grantsProblems } from "./connectors.mjs";
import { agentProblems, JOBS, jobsOf, knownRoles, roleJobsOf } from "./jobs.mjs";
import { stepNamesOf, stepsOf } from "./pipeline.mjs";
import { clashesOf, EVERY_PRODUCT } from "./packs.mjs";
import { AGENTS, CONNECTORS, DATABASES, fillIn, HOSTS, isPrefixNeeded, namesOf, pluginProblems, PLUGINS, PROVIDERS, readPacks, REGISTRIES, settingProblems, STEPS, TARGETS } from "./plugins.mjs";

export const NAME = /^[a-z][a-z0-9-]*$/;
export const PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const EXTERNAL_TARGETS = ["eas", "none"];

const readYaml = (file) => load(readFileSync(file, "utf8")) ?? {};

const CHOICES = { model: PROVIDERS, database: DATABASES };

const usesAgentInCi = (stack, project) =>
  stack?.template === "requests" && !PROVIDERS.find(({ name }) => name === (project.model ?? stack.model))?.builds_itself;

export const areRequestsBuiltInCi = ({ projects = [] }) => projects.some((project) => usesAgentInCi(project, project));

const choiceProblems = (where, project, stack) =>
  Object.entries(CHOICES).flatMap(([key, plugins]) => {
    if (project[key] === undefined) return [];
    if (!stack?.[key]) return [`${where}: a project of the stack "${project.stack}" has no ${key} to choose`];
    return plugins.some(({ name }) => name === project[key]) ? [] : [`${where}: ${key} must be one of ${namesOf(plugins)}`];
  });

const fill = (pattern, values) => pattern.replace(/\{(\w+)\}/g, (whole, key) => values[key] ?? whole);

const merge = (base, over) => {
  if (over === undefined || over === null) return base;
  if (Array.isArray(base) || Array.isArray(over) || typeof base !== "object" || typeof over !== "object") return over;
  const merged = { ...base };
  for (const key of Object.keys(over)) merged[key] = key in base ? merge(base[key], over[key]) : over[key];
  return merged;
};

export const envKey = (name) => name.toUpperCase().replace(/[^A-Z0-9]+/g, "_");

export const moduleOf = (product, projectName) =>
  projectName.startsWith(`${product.name}-`) ? projectName.slice(product.name.length + 1) : projectName;

export const packageOf = (product, projectName) =>
  `${product.package}.${moduleOf(product, projectName).replace(/-/g, "_")}`;

const registryHost = (registry, repository) => {
  if (registry.image_prefix) return registry.image_prefix;
  const plugin = REGISTRIES.find(({ name }) => name === registry.provider);
  return fillIn(plugin?.settings.image_prefix?.default ?? "", repository).toLowerCase();
};

const manifestFolder = (product, unit) => `k8s/${product.name}/${unit}`;

const ownedByApp = (project, app) =>
  (project.app_owned ?? []).map((pattern) => `${project.path}/${fill(pattern, { app: app.key })}`);

const unitOf = (config, project, app) => {
  const name = app?.name ?? project.name;
  const target = app?.target ?? project.target ?? "none";
  const url = (app?.url ?? project.url ?? "").replace(/\/$/, "");
  const siblings = (project.apps ?? []).filter((other) => other.key !== app?.key);
  return {
    name,
    key: envKey(name),
    project: project.name,
    path: project.path,
    stack: project.stack,
    role: project.role,
    wave: project.wave,
    app: app?.key ?? "",
    target,
    provider: config.targets[target]?.provider ?? target,
    served: TARGETS.some(({ name: provider }) => provider === config.targets[target]?.provider),
    service_id: app?.service_id ?? project.service_id ?? "",
    version: { ...project.version, ...(app ? { key: `${app.key}Version` } : {}) },
    image: `${registryHost(config.registry, config.repository)}/${name}`,
    build_args: app ? { APP_TYPE: app.key } : {},
    port: project.port ?? 8080,
    model: project.model ?? "",
    database: project.database ?? "",
    single_replica: project.single_replica ?? false,
    url,
    health: { path: "/", expect: "", ...(project.health ?? {}), ...(app?.health ?? {}) },
    manifests: manifestFolder(config.product, name),
    include: [`${project.path}/*`, `${manifestFolder(config.product, name)}/*`],
    exclude: siblings.flatMap((other) => ownedByApp(project, other)),
  };
};

const addSharedCode = (projects, units) => {
  for (const project of projects.filter((candidate) => candidate.shares_with)) {
    const source = projects.find((candidate) => candidate.name === project.shares_with);
    const unit = units.find((candidate) => candidate.project === project.name);
    if (!source?.shared_code || !unit) continue;
    unit.include.push(`${source.path}/${source.shared_code}`);
    unit.exclude.push(
      ...(source.web_only ?? []).map((pattern) => `${source.path}/${pattern}`),
      ...(source.apps ?? []).flatMap((app) => ownedByApp(source, app)),
    );
    for (const other of units.filter((candidate) => candidate.project === source.name)) {
      other.exclude.push(...ownedByApp(source, { key: "mobile" }));
    }
  }
};

const DEFAULT_MODELS = Object.fromEntries(AGENTS.map(({ name, default_model: model = "" }) => [name, model]));

const DEFAULT_HOST = "github";
const DEFAULT_DATABASE = "postgres";

export const packsFor = (projects = []) =>
  readPacks()
    .filter(({ fits = [], database }) => fits === EVERY_PRODUCT || projects.some((project) => fits.includes(project.stack) && (!database || (project.database ?? DEFAULT_DATABASE) === database)))
    .map(({ name }) => name);

export const skillPacksOf = ({ skill_packs: chosen, superpowers } = {}, projects = []) =>
  chosen ?? packsFor(projects).filter((name) => name !== "superpowers" || superpowers !== false);

const packsIn = (names) => {
  const packs = readPacks();
  return names.map((wanted) => packs.find(({ name }) => name === wanted)).filter(Boolean);
};

export const newPacks = ({ agents, projects }, added) => {
  const known = skillPacksOf(agents, projects);
  const before = packsFor(projects);
  return packsFor(added)
    .filter((name) => !known.includes(name) && !before.includes(name))
    .filter((name) => clashesOf(packsIn([...known, name])).length === 0);
};

const HISTORY_DAYS = 180;

const addressOf = ({ host, address }) => (address || HOSTS.find(({ name }) => name === host)?.settings.address?.default || "").replace(/\/+$/, "");

export const expandConfig = (raw, stacks) => {
  const config = {
    product: { name: "sf", title: "", description: "", package: "com.sf", ...raw.product },
    repository: { owner: "", name: "", host: DEFAULT_HOST, address: "", default_branch: "main", approvers: [], ...raw.repository },
    agents: { tools: [], ci_runner: "none", bot_login: "", servers: {}, roles: {}, prices: {}, monthly_usd: "", history_days: HISTORY_DAYS, ...raw.agents, connectors: raw.agents?.connectors ?? {}, skill_packs: skillPacksOf(raw.agents, raw.projects), models: { ...DEFAULT_MODELS, ...raw.agents?.models } },
    registry: { provider: "ghcr", image_prefix: "", ...raw.registry },
    targets: raw.targets ?? {},
    ci: raw.ci ?? {},
  };
  config.repository.address = addressOf(config.repository);
  config.ci = withPluginRules(config);
  config.steps = stepsOf(config).map(({ name, title, stage, blocks, needs, writes, rules = "head", once = false, id }) => ({ name, title, stage, blocks, needs, writes, rules, once, folder: `factory/plugins/steps/${id}` }));
  config.agents.commands = Object.fromEntries(AGENTS.map(({ name, command }) => [name, command]));
  config.agents.start_skill = packsIn(config.agents.skill_packs).find(({ start }) => start)?.start ?? "";
  config.agents.connector_tools = allowedTools(config.agents.connectors, CONNECTORS);
  config.agents.jobs = jobsOf(config);
  if (config.repository.approvers.length === 0 && config.repository.owner) {
    config.repository.approvers = [config.repository.owner];
  }
  config.projects = (raw.projects ?? []).map((project) => {
    const stack = merge(stacks[project.stack] ?? {}, project);
    return {
      apps: [],
      ...stack,
      title: project.title ?? stack.title ?? "",
      package: project.package ?? packageOf(config.product, project.name),
    };
  });
  config.agents.role_jobs = roleJobsOf(config);
  config.units = config.projects
    .flatMap((project) =>
      project.apps.length > 0
        ? project.apps.map((app) => unitOf(config, project, { ...app, name: app.name ?? `${project.name}-${app.key}` }))
        : [unitOf(config, project)],
    )
    .sort((left, right) => left.wave - right.wave);
  addSharedCode(config.projects, config.units);
  return config;
};

const agentPrefixes = ({ agents, ci }) => more(agents.tools.map((tool) => `${tool}/`), ci.branches.agent_prefixes ?? []);

const FIRST_PHONES_PERCENT = 10;
const more = (known = [], added) => [...new Set([...known, ...added])];
const everyOf = (plugins, key) => plugins.flatMap((plugin) => plugin[key] ?? []);

const branchesOf = (config) => {
  const { branches } = config.ci;
  const prefixes = agentPrefixes(config);
  const names = prefixes.map((prefix) => prefix.replace(/\/$/, "")).join("|");
  return { ...branches, agent_prefixes: prefixes, allowed_pattern: branches.allowed_pattern?.replace("{agents}", names) };
};

const riskOf = ({ ci: { risk } }) => ({
  ...risk,
  critical: more(risk.critical, everyOf([...HOSTS, ...TARGETS], "critical")),
  gates: more(risk.gates, everyOf(AGENTS, "gates")),
});

const repairOf = ({ ci: { repair } }) => {
  const folders = [...HOSTS.map(({ files_in: folder }) => folder), ".agents", ...everyOf(AGENTS, "folder")];
  return { ...repair, protected_paths: more(repair.protected_paths, [...folders.map((folder) => `${folder}/*`), ...everyOf(HOSTS, "critical"), ".mcp.json"]) };
};

const commitsOf = ({ ci: { commits }, targets }) => {
  const providers = new Set(Object.values(targets).map((target) => target?.provider));
  return { ...commits, extra_scopes: more(commits.extra_scopes, everyOf(TARGETS.filter(({ name }) => providers.has(name)), "scope")) };
};

const RULES_WITH_PLUGINS = { branches: branchesOf, risk: riskOf, repair: repairOf, commits: commitsOf };

const withPluginRules = (config) => {
  const written = Object.entries(RULES_WITH_PLUGINS).filter(([section]) => config.ci[section]);
  return { ...config.ci, mobile: { rollout_percent: FIRST_PHONES_PERCENT, ...config.ci.mobile }, ...Object.fromEntries(written.map(([section, ruleOf]) => [section, ruleOf(config)])) };
};

const historyProblems = (days = HISTORY_DAYS) => (Number.isInteger(days) && days > 0 ? [] : ["agents.history_days must be a whole number of days, 1 or more"]);

const duplicates = (values) => values.filter((value, index) => values.indexOf(value) !== index);

const skillPackProblems = (names) => {
  if (!Array.isArray(names)) return ["agents.skill_packs must be a list, like [superpowers]"];
  return [
    ...names.filter((name) => packsIn([name]).length === 0).map((name) => `agents.skill_packs: there is no pack "${name}"; there are ${namesOf(readPacks())}`),
    ...duplicates(names).map((name) => `agents.skill_packs names "${name}" twice`),
    ...clashesOf(packsIn([...new Set(names)])).map((clash) => `agents.skill_packs: ${clash}`),
  ];
};

export const problemsOf = (raw, stacks) => {
  const problems = [];
  const report = (condition, message) => condition && problems.push(message);
  const targets = raw.targets ?? {};
  const projects = raw.projects ?? [];
  const names = projects.flatMap((project) => [
    project.name,
    ...(project.apps ?? []).map((app) => app.name ?? `${project.name}-${app.key}`),
  ]);

  report(!NAME.test(raw.product?.name ?? ""), "product.name must be lower case letters, digits and dashes");
  report(!PACKAGE.test(raw.product?.package ?? "com.sf"), "product.package must look like com.example");
  const host = HOSTS.find(({ name }) => name === (raw.repository?.host ?? DEFAULT_HOST));
  report(!host, `repository.host must be one of ${namesOf(HOSTS)}`);
  if (host) problems.push(...settingProblems(host, raw.repository ?? {}, "repository"));
  report(!raw.ci, "the ci section is missing");
  const registry = REGISTRIES.find((candidate) => candidate.name === (raw.registry?.provider ?? "ghcr"));
  report(!registry, `registry.provider must be one of ${namesOf(REGISTRIES)}`);
  if (registry && Object.keys(targets).length > 0) problems.push(...settingProblems(registry, raw.registry ?? {}, "registry"));
  const isPrefixMissing = registry && Object.keys(targets).length > 0 && !registry.settings.image_prefix.required && !raw.registry?.image_prefix && isPrefixNeeded(registry, raw.repository ?? {});
  report(isPrefixMissing, `registry.image_prefix is missing: ${raw.repository?.address} has a registry of its own, like ${registry?.settings.image_prefix.example}`);
  for (const tool of raw.agents?.tools ?? []) {
    report(!AGENTS.some(({ name }) => name === tool), `agents.tools: unknown tool "${tool}"`);
  }
  problems.push(...skillPackProblems(skillPacksOf(raw.agents, projects)));
  for (const name of (raw.ci && stepNamesOf(raw.ci)) ?? []) {
    report(!STEPS.some((step) => step.name === name), `ci.steps: there is no step "${name}"; there are ${namesOf(STEPS)}`);
  }
  problems.push(...agentProblems(raw.agents ?? {}, raw.ci, projects));
  problems.push(...historyProblems(raw.agents?.history_days));
  problems.push(...grantsProblems(raw.agents?.connectors ?? {}, { connectors: CONNECTORS, tools: raw.agents?.tools ?? [], sharing: AGENTS.filter((agent) => agent.shares_connectors).map(({ name }) => name), roles: knownRoles(projects), jobs: JOBS }));
  report(
    ![...(raw.agents?.tools ?? []), "none"].includes(raw.agents?.ci_runner ?? "none"),
    "agents.ci_runner must be one of agents.tools, or none",
  );
  for (const [name, target] of Object.entries(targets)) {
    const plugin = TARGETS.find((candidate) => candidate.name === target?.provider);
    report(!plugin, `targets.${name}.provider must be one of ${namesOf(TARGETS)}`);
    if (plugin) problems.push(...settingProblems(plugin, target, `targets.${name}`));
  }
  for (const name of new Set(duplicates(names))) report(true, `the name "${name}" is used twice`);
  for (const project of projects) {
    const where = `project "${project.name}"`;
    report(!NAME.test(project.name ?? ""), `${where}: the name must be lower case letters, digits and dashes`);
    problems.push(...choiceProblems(where, project, stacks[project.stack]));
    report(
      usesAgentInCi(stacks[project.stack], project) && (raw.agents?.ci_runner ?? "none") === "none",
      `${where}: with the model "${project.model}" the agent in CI writes the code, so agents.ci_runner must not be none`,
    );
    report(!stacks[project.stack], `${where}: unknown stack "${project.stack}"`);
    report(!project.path || path.isAbsolute(project.path) || project.path.includes(".."), `${where}: the path must stay in the repository`);
    report(
      project.shares_with && !projects.some((other) => other.name === project.shares_with),
      `${where}: shares_with names a project that does not exist`,
    );
    for (const part of [project, ...(project.apps ?? [])]) {
      report(
        part.target && !targets[part.target] && !EXTERNAL_TARGETS.includes(part.target),
        `${where}: unknown target "${part.target}"`,
      );
    }
  }
  return problems;
};

export const readRaw = (root) => readYaml(process.env.FACTORY_FILE || path.join(root, "factory.yml"));
export const readStacks = (root) => readYaml(path.join(root, "factory/stacks.yml"));

export const loadConfig = (root) => {
  const file = process.env.FACTORY_FILE || path.join(root, "factory.yml");
  if (!existsSync(file)) throw new Error(`${file} does not exist`);
  const broken = pluginProblems(PLUGINS);
  if (broken.length > 0) throw new Error(broken.join("\n"));
  const raw = readRaw(root);
  const stacks = readStacks(root);
  const problems = problemsOf(raw, stacks);
  if (problems.length > 0) throw new Error(`factory.yml is not valid:\n${problems.map((line) => `  - ${line}`).join("\n")}`);
  return expandConfig(raw, stacks);
};
