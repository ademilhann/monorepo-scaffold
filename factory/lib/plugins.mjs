import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { load } from "../vendor/js-yaml.mjs";
import { connectorProblems } from "./connectors.mjs";
import { packProblems } from "./packs.mjs";
import { manifestsOnShelf } from "./parts.mjs";
import { hasShelf } from "./shelf.mjs";

const PLACE = fileURLToPath(new URL("../plugins", import.meta.url));
const ROOT = path.resolve(PLACE, "../..");
const MANIFEST = "plugin.yml";
const CONTRACTS = [1];
const NAME = /^[a-z][a-z0-9_]*$/;
const SECRET = /^[A-Z][A-Z0-9_]*$/;
const STEP_STAGES = ["pull_request", "project", "summary"];
const STEP_NEEDS = ["agent", "description", "comments"];
const STEP_WRITES = ["comment", "description"];

const notIn = (known, what, given) => (Array.isArray(given) ? given : [given]).filter((value) => !known.includes(value)).map((value) => `${what} "${value}" is not one of ${known.join(", ")}`);

const stepProblems = ({ stage, blocks, needs = [], writes = [], once = false, rules = "head" }) => [
  ...notIn([true, false], "once", once),
  ...notIn(stage === "pull_request" ? ["head", "base"] : ["head"], "rules", rules),
  ...notIn(STEP_STAGES, "stage", stage),
  ...notIn([true, false], "blocks", blocks),
  ...notIn(STEP_NEEDS, "needs", needs),
  ...notIn(STEP_WRITES, "writes", writes),
];

const databaseProblems = ({ address, test_service: service }) => [
  ...(address?.example && address?.how ? [] : ["address needs an example and a how"]),
  ...(service?.address ? [] : ["test_service.address is missing"]),
];

const providerProblems = ({ values = [] }) =>
  values.filter(({ name, help }) => !SECRET.test(name) || !help).map(({ name }) => `value "${name}" needs a name in capitals and a help`);

const HOST_ACTIONS = [
  "pull", "reviews", "files", "checks", "commits", "message_of", "pull_name", "head_ref",
  "comment", "comments", "describe", "labels", "label", "unlabel", "merge", "recorded",
  "locks", "open_lock", "comment_lock", "pull_of_branch", "open_pull", "start_release", "run_url",
];

export const KINDS = {
  target: { folder: "targets", parts: ["driver.sh", "setup.mjs"], script: "driver.sh", actions: ["apply", "snapshot", "restore", "undo"] },
  registry: { folder: "registries", parts: ["registry.sh"], script: "registry.sh", actions: ["user", "password"] },
  agent: { folder: "agents", parts: ["agent.sh", "files.mjs"], script: "agent.sh", actions: ["ask", "work"] },
  model: { folder: "models", parts: ["model.sh"], script: "model.sh", actions: ["connect"] },
  host: { folder: "hosts", parts: ["host.sh", "files.mjs", "setup.mjs"], script: "host.sh", actions: HOST_ACTIONS },
  step: { folder: "steps", parts: ["run.sh"], actions: [], check: stepProblems },
  database: { folder: "databases", parts: [], actions: [], check: databaseProblems },
  provider: { folder: "providers", parts: [], actions: [], check: providerProblems },
  connector: { folder: "connectors", parts: [], actions: [], check: connectorProblems },
  pack: { folder: "packs", parts: ["skills"], actions: [], check: packProblems },
};

const foldersIn = (place) =>
  existsSync(place)
    ? readdirSync(place, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && existsSync(path.join(place, entry.name, MANIFEST)))
        .map((entry) => entry.name)
        .sort()
    : [];

const manifestFrom = (read) => {
  try {
    return load(read());
  } catch (error) {
    return { unreadable: error.message.split("\n")[0] };
  }
};

const shelvedIn = (kind, place, present) => (place === PLACE ? manifestsOnShelf(ROOT, KINDS[kind].folder).filter(({ name }) => !present.includes(name)) : []);

export const readPlugins = (kind, place = PLACE) => {
  const home = path.join(place, KINDS[kind].folder);
  const present = foldersIn(home);
  const pluginOf = (id, read) => ({ settings: {}, secrets: [], ...manifestFrom(read), id, folder: path.join(home, id), expected: kind });
  return [
    ...present.map((id) => pluginOf(id, () => readFileSync(path.join(home, id, MANIFEST), "utf8"))),
    ...shelvedIn(kind, place, present).map(({ name, text }) => pluginOf(name, () => text)),
  ].sort((one, other) => (one.id < other.id ? -1 : 1));
};

const isOnShelf = ({ folder }) => folder.startsWith(PLACE) && hasShelf(ROOT) && !existsSync(folder);

const missingActions = ({ folder, name }, { actions, script }) => {
  const text = readFileSync(path.join(folder, script), "utf8");
  return actions
    .map((action) => `${name}_${action}`)
    .filter((action) => !new RegExp(`^${action}\\(\\)`, "m").test(text))
    .map((action) => `${script} does not define ${action}`);
};

const problemsOfPlugin = (plugin) => {
  const { contract, expected, folder, id, kind, name, secrets, title, unreadable } = plugin;
  if (isOnShelf(plugin)) return [];
  if (unreadable) return [`${MANIFEST} cannot be read: ${unreadable}`];
  if (!CONTRACTS.includes(contract)) return [`contract ${contract} is not one this factory knows: ${CONTRACTS.join(", ")}`];
  const absent = KINDS[expected].parts.filter((part) => !existsSync(path.join(folder, part)));
  return [
    ...(kind === expected ? [] : [`kind must be ${expected}`]),
    ...(name === id && NAME.test(name) ? [] : ["name must be the name of its folder: lower case letters, digits and underscores"]),
    ...(title ? [] : ["title is missing"]),
    ...secrets.filter((secret) => !SECRET.test(secret.name) || !secret.purpose).map((secret) => `secret "${secret.name}" needs a name in capitals and a purpose`),
    ...absent.map((part) => `${part} is missing`),
    ...(absent.length > 0 || !KINDS[expected].script ? [] : missingActions(plugin, KINDS[expected])),
    ...(KINDS[expected].check?.(plugin) ?? []),
  ];
};

export const pluginProblems = (plugins) =>
  plugins.flatMap((plugin) => problemsOfPlugin(plugin).map((problem) => `plugin ${KINDS[plugin.expected].folder}/${plugin.id}: ${problem}`));

export const TARGETS = readPlugins("target");
export const REGISTRIES = readPlugins("registry");
export const AGENTS = readPlugins("agent");
export const MODELS = readPlugins("model");
export const HOSTS = readPlugins("host");
export const STEPS = readPlugins("step");
export const DATABASES = readPlugins("database");
export const PROVIDERS = readPlugins("provider");
export const CONNECTORS = readPlugins("connector");
export const readPacks = () => readPlugins("pack");
export const PACKS = readPacks();
export const PLUGINS = [...TARGETS, ...REGISTRIES, ...AGENTS, ...MODELS, ...HOSTS, ...STEPS, ...DATABASES, ...PROVIDERS, ...CONNECTORS, ...PACKS];

export const namesOf = (plugins) => plugins.map(({ name }) => name).join(", ");

export const settingProblems = ({ settings }, target, where) =>
  Object.entries(settings).flatMap(([key, { required, values }]) => {
    if (!target[key]) return required ? [`${where}.${key} is missing`] : [];
    return values && !values.includes(target[key]) ? [`${where}.${key} must be one of ${values.join(", ")}`] : [];
  });

const matches = ({ settings }, target, when = {}) =>
  Object.entries(when).every(([key, value]) => (target[key] || settings[key]?.default) === value);

const jobsWith = ({ jobs }, isWanted) => Object.values(jobs).filter((job) => job.in_ci && isWanted(job));

const USERS = {
  target: ({ targets }) => Object.values(targets),
  registry: ({ registry }) => [registry],
  agent: ({ agents }) => jobsWith(agents, ({ server }) => !server).map(({ tool }) => ({ provider: tool })),
  model: ({ agents }) => jobsWith(agents, ({ server }) => server).map(({ server }) => agents.servers[server]),
  host: ({ repository }) => [{ ...repository, provider: repository.host }],
  step: () => [],
  database: () => [],
  provider: () => [],
  connector: () => [],
  pack: ({ agents }) => agents.skill_packs.map((provider) => ({ provider })),
};

const usersOf = (config, plugin) => USERS[plugin.kind](config).filter(({ provider }) => provider === plugin.name);

export const hostOf = ({ repository }) => HOSTS.find(({ name }) => name === repository.host);

const isOwnServer = ({ host, address }) => Boolean(address) && address !== HOSTS.find(({ name }) => name === host)?.settings.address.default;

export const isPrefixNeeded = ({ name, settings }, repository) => Boolean(settings.image_prefix.required) || (name === repository.host && isOwnServer(repository));

export const runnerOf = ({ agents }) => AGENTS.find(({ name }) => name === agents.ci_runner);

export const agentSecretNames = (config) => secretsOf(config, [...AGENTS, ...MODELS]).map(({ name }) => name);

export const secretsOfPlugin = (plugin, user) => (plugin?.secrets ?? []).filter(({ when }) => matches(plugin, user, when));

export const secretsOf = (config, plugins) =>
  plugins.flatMap((plugin) => {
    const users = usersOf(config, plugin);
    return plugin.secrets.filter(({ when }) => users.some((user) => matches(plugin, user, when)));
  });

export const fillIn = (text, values) => text.replace(/\{(\w+)\}/g, (whole, key) => values[key] ?? "");

const LONGEST_TOKEN_NAME = 40;

const tokenNameOf = ({ repository }) => `${repository.name}-release`.slice(0, LONGEST_TOKEN_NAME);

export const describeSecret = (config, name) => {
  const owners = PLUGINS.filter(({ secrets }) => secrets.some((secret) => secret.name === name));
  const plugin = owners.find((owner) => usersOf(config, owner).length > 0) ?? owners[0];
  const { title = "", page = "", how = "" } = plugin?.secrets.find((secret) => secret.name === name) ?? {};
  return { title, how, page: fillIn(page, { ...config.repository, token_name: tokenNameOf(config), ...(plugin && usersOf(config, plugin)[0]) }) };
};

const inUse = (config, plugins) => plugins.filter((plugin) => usersOf(config, plugin).length > 0);

export const registrySecretNames = (config) => [...new Set(inUse(config, REGISTRIES).flatMap(({ secrets }) => secrets.map(({ name }) => name)))];

export const driverSecrets = (config, plugins = TARGETS) =>
  inUse(config, plugins).flatMap(({ secrets }) => secrets.filter(({ used_by: user }) => user !== "setup").map(({ name }) => name));

const LOADED = [];

const loadInto = async ({ plugins, file, parts }) => {
  const owners = plugins.filter(({ name, folder }) => !parts[name] && existsSync(path.join(folder, file)));
  const found = await Promise.all(owners.map(({ folder }) => import(pathToFileURL(path.join(folder, file)).href)));
  for (const [index, { name }] of owners.entries()) parts[name] = found[index];
};

export const partsOf = async (plugins, file) => {
  const entry = { plugins, file, parts: {} };
  LOADED.push(entry);
  await loadInto(entry);
  return entry.parts;
};

export const loadNewParts = async () => {
  for (const entry of LOADED) await loadInto(entry);
};
