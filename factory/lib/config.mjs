import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { load } from "../vendor/js-yaml.mjs";

export const NAME = /^[a-z][a-z0-9-]*$/;
export const PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const PROVIDERS = ["kubernetes", "railway", "coolify"];
const REGISTRIES = ["ghcr", "digitalocean", "custom"];
export const AGENT_TOOLS = ["claude", "codex", "cursor"];
const EXTERNAL_TARGETS = ["eas", "none"];

const readYaml = (file) => load(readFileSync(file, "utf8")) ?? {};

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
  if (registry.provider === "ghcr") return `ghcr.io/${repository.owner}/${repository.name}`.toLowerCase();
  return "";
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
    service_id: app?.service_id ?? project.service_id ?? "",
    version: { ...project.version, ...(app ? { key: `${app.key}Version` } : {}) },
    image: `${registryHost(config.registry, config.repository)}/${name}`,
    build_args: app ? { APP_TYPE: app.key } : {},
    port: project.port ?? 8080,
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

export const expandConfig = (raw, stacks) => {
  const config = {
    product: { name: "ms", title: "", description: "", package: "com.ms", ...raw.product },
    repository: { owner: "", name: "", default_branch: "main", approvers: [], ...raw.repository },
    agents: { tools: [], ci_runner: "none", bot_login: "", superpowers: false, ...raw.agents, models: { claude: "claude-opus-5-6", codex: "", cursor: "", ...raw.agents?.models } },
    registry: { provider: "ghcr", image_prefix: "", ...raw.registry },
    targets: raw.targets ?? {},
    ci: raw.ci ?? {},
  };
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

const duplicates = (values) => values.filter((value, index) => values.indexOf(value) !== index);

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
  report(!PACKAGE.test(raw.product?.package ?? "com.ms"), "product.package must look like com.example");
  report(!raw.ci, "the ci section is missing");
  report(
    !REGISTRIES.includes(raw.registry?.provider ?? "ghcr"),
    `registry.provider must be one of ${REGISTRIES.join(", ")}`,
  );
  for (const tool of raw.agents?.tools ?? []) {
    report(!AGENT_TOOLS.includes(tool), `agents.tools: unknown tool "${tool}"`);
  }
  report(
    ![...(raw.agents?.tools ?? []), "none"].includes(raw.agents?.ci_runner ?? "none"),
    "agents.ci_runner must be one of agents.tools, or none",
  );
  for (const [name, target] of Object.entries(targets)) {
    report(!PROVIDERS.includes(target?.provider), `targets.${name}.provider must be one of ${PROVIDERS.join(", ")}`);
    report(target?.provider === "railway" && !target.environment_id, `targets.${name}.environment_id is missing`);
    report(target?.provider === "coolify" && !target.url, `targets.${name}.url is missing`);
  }
  for (const name of new Set(duplicates(names))) report(true, `the name "${name}" is used twice`);
  for (const project of projects) {
    const where = `project "${project.name}"`;
    report(!NAME.test(project.name ?? ""), `${where}: the name must be lower case letters, digits and dashes`);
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
  const raw = readRaw(root);
  const stacks = readStacks(root);
  const problems = problemsOf(raw, stacks);
  if (problems.length > 0) throw new Error(`factory.yml is not valid:\n${problems.map((line) => `  - ${line}`).join("\n")}`);
  return expandConfig(raw, stacks);
};
