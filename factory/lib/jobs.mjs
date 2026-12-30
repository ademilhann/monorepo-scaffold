import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AGENTS, MODELS, namesOf, secretsOfPlugin, settingProblems, STEPS } from "./plugins.mjs";

const NOBODY = "none";
const DEFAULT = "default";
export const VENDOR_ACTION = "github.yml";
const ON_THE_MACHINE = ["review"];
const SETTINGS = ["tool", "server", "model", "hard_model", "max_usd"];
const SHARED_SETTINGS = ["server", "model", "max_usd"];
const PRICES = ["input", "cached", "output"];
const REVIEWER = "reviewer";
const ROLE_CHOICES = ["tool", "server", "model"];
const ROLE_PLACE = fileURLToPath(new URL("../roles", import.meta.url));
const TEAM_ROLES = readdirSync(ROLE_PLACE).filter((file) => file.endsWith(".md") && !file.startsWith(`${REVIEWER}-`)).map((file) => path.basename(file, ".md"));

const agentSteps = STEPS.filter(({ needs = [] }) => needs.includes("agent"));
export const JOBS = ["implement", "repair", "explain", "retro", ...ON_THE_MACHINE, ...agentSteps.map(({ name }) => name)];

const LIGHT_JOBS = agentSteps.filter(({ light }) => light).map(({ name }) => name);

const agentOf = (name) => AGENTS.find((agent) => agent.name === name);
const providerOf = (name) => MODELS.find((model) => model.name === name);

const isPositive = (value) => typeof value === "number" && value > 0;

const pick = (source, keys) => Object.fromEntries(keys.filter((key) => source[key]).map((key) => [key, source[key]]));

const roleOfStep = (name) => agentSteps.find((step) => step.name === name)?.role;

const settingsOf = ({ jobs = {}, roles = {} }, name, runner) => {
  const { [DEFAULT]: shared = {} } = jobs;
  const own = { ...pick(roles[roleOfStep(name)] ?? {}, ROLE_CHOICES), ...jobs[name] };
  const choice = own.tool || own.server ? own : { ...shared, ...own };
  return { tool: own.tool ?? runner, server: choice.server ?? "", model: choice.model ?? "", hard_model: own.hard_model ?? "", max_usd: own.max_usd ?? shared.max_usd };
};

const modelOf = ({ models }, name, { tool, server, model }) => {
  if (model || server) return model;
  const light = LIGHT_JOBS.includes(name) && agentOf(tool)?.light_model;
  return light || models[tool] || "";
};

const secretOf = (tool, server) => {
  const { name = "", env = "", optional = false } = secretsOfPlugin(server ? providerOf(server.provider) : agentOf(tool), server ?? {})[0] ?? {};
  return { name, env, optional };
};

const hasVendorAction = (tool) => existsSync(path.join(agentOf(tool)?.folder ?? "", VENDOR_ACTION));

const settingOfRole = ({ roles = {} }, role) => ({ ...(role.endsWith(`-${REVIEWER}`) && roles[REVIEWER]), ...roles[role] });

export const isRoleOn = (agents, role) => settingOfRole(agents, role).enabled !== false;

const isWanted = (name, { ci, steps }) => {
  if (ON_THE_MACHINE.includes(name)) return false;
  if (name === "retro") return Boolean(ci.retro?.enabled);
  return !agentSteps.some((step) => step.name === name) || steps.some((step) => step.name === name);
};

const jobOf = (config, name, settings) => {
  const { agents } = config;
  const { tool } = settings;
  const server = settings.server ? agents.servers[settings.server] : undefined;
  const plugin = agentOf(tool);
  return {
    name,
    tool,
    server: settings.server,
    provider: server?.provider ?? "",
    address: server?.address ?? "",
    context: server?.context ?? "",
    model: modelOf(agents, name, settings),
    hard_model: settings.hard_model,
    max_usd: plugin?.stops_at_cost && !server ? (settings.max_usd ?? "") : "",
    secret: secretOf(tool, server),
    install: plugin?.install ?? [],
    way: server ? `${tool}-${server.provider}` : tool,
    vendor: !server && hasVendorAction(tool),
    in_ci: tool !== NOBODY && isWanted(name, config),
  };
};

export const jobsOf = (config) => Object.fromEntries(JOBS.map((name) => [name, jobOf(config, name, settingsOf(config.agents, name, config.agents.ci_runner))]));

const isElsewhere = ({ tool, server }, host) => Boolean(server) || (Boolean(tool) && tool !== host);

export const sessionOfRole = ({ agents }, role, host) => {
  const settings = settingOfRole(agents, role);
  return isElsewhere(settings, host) ? settings : undefined;
};

const roleNamesOf = (projects) => [...TEAM_ROLES, ...projects.map(({ name }) => `${name}-${REVIEWER}`)];

export const roleJobsOf = (config) =>
  Object.fromEntries(
    roleNamesOf(config.projects)
      .map((role) => [role, settingOfRole(config.agents, role)])
      .filter(([, { tool }]) => tool)
      .map(([role, { tool, server = "", model = "" }]) => [role, { ...jobOf(config, role, { tool, server, model, hard_model: "" }), in_ci: false }]),
  );

const isStep = ({ name }) => agentSteps.some((step) => step.name === name);

export const jobsOfWorkflows = ({ agents }) => Object.values(agents.jobs).filter((job) => job.in_ci && !isStep(job));

export const roleModelOf = ({ agents }, tool, role) => {
  const settings = settingOfRole(agents, role);
  return (settings.tool === tool && settings.model) || settings[tool] || agents.models[tool] || "";
};

const unknownKeys = (where, given, known) =>
  Object.keys(given ?? {}).filter((key) => !known.includes(key)).map((key) => `${where}: "${key}" is not one of ${known.join(", ")}`);

const serverProblems = ({ servers = {} }) =>
  Object.entries(servers).flatMap(([name, server]) => {
    const where = `agents.servers.${name}`;
    const provider = providerOf(server?.provider);
    if (!provider) return [`${where}.provider must be one of ${namesOf(MODELS)}`];
    return settingProblems(provider, server, where);
  });

const amountProblems = (where, amount) => (amount === undefined || isPositive(amount) ? [] : [`${where} must be an amount of US dollars above 0`]);

const useProblems = (agents, name) => {
  const own = agents.jobs?.[name] ?? {};
  const { tool, server, model } = settingsOf(agents, name, agents.ci_runner ?? NOBODY);
  const where = own.tool || own.server ? `agents.jobs.${name}` : `agents.jobs.${DEFAULT}`;
  if (tool === NOBODY) return [];
  if (!(agents.tools ?? []).includes(tool)) return [`agents.jobs.${name}.tool must be one of agents.tools`];
  const wantsLimit = own.max_usd !== undefined && (server || !agentOf(tool)?.stops_at_cost);
  const limit = wantsLimit ? [`agents.jobs.${name}.max_usd: ${server ? "a model server" : tool} cannot stop at an amount; only ${namesOf(AGENTS.filter((agent) => agent.stops_at_cost))} with its own models can`] : [];
  if (!server) return limit;
  const { provider } = agents.servers?.[server] ?? {};
  if (!provider) return [`${where}.server: there is no "${server}" under agents.servers`];
  const plugin = providerOf(provider);
  if (!plugin) return [];
  return [
    ...limit,
    ...(plugin.agents.includes(tool) ? [] : [`${where}: ${plugin.name} works with ${plugin.agents.join(", ")}, not with ${tool}${plugin.refusals?.[tool] ? `. ${plugin.refusals[tool]}` : ""}`]),
    ...(model ? [] : [`${where}.model is missing: name the model of ${server}`]),
  ];
};

const priceProblems = ({ prices = {} }) =>
  Object.entries(prices).flatMap(([model, price]) => [
    ...unknownKeys(`agents.prices.${model}`, price, PRICES),
    ...(isPositive(price?.input) && isPositive(price?.output) ? [] : [`agents.prices.${model} needs input and output, in US dollars for a million tokens`]),
  ]);

const serverOfRoleProblems = ({ servers = {} }, where, { tool, server, model }) => {
  const plugin = providerOf(servers[server]?.provider);
  if (!plugin) return [`${where}.server: there is no "${server}" under agents.servers`];
  return [
    ...(plugin.agents.includes(tool) ? [] : [`${where}: ${plugin.name} works with ${plugin.agents.join(", ")}, not with ${tool}${plugin.refusals?.[tool] ? `. ${plugin.refusals[tool]}` : ""}`]),
    ...(model ? [] : [`${where}.model is missing: name the model of ${server}`]),
  ];
};

const choiceProblems = (agents, where, role) => {
  const { tool, server, model, enabled } = role;
  if (enabled !== undefined && typeof enabled !== "boolean") return [`${where}.enabled must be true or false`];
  if (!tool) return server || model ? [`${where}.tool is missing: name the tool that uses this ${server ? "server" : "model"}`] : [];
  if (!(agents.tools ?? []).includes(tool)) return [`${where}.tool must be one of agents.tools`];
  return server ? serverOfRoleProblems(agents, where, role) : [];
};

export const knownRoles = (projects) => [...TEAM_ROLES, REVIEWER, ...projects.map(({ name }) => `${name}-${REVIEWER}`)];

const roleProblems = (agents, projects) => {
  const known = knownRoles(projects);
  return [
    ...unknownKeys("agents.roles", agents.roles, known),
    ...Object.entries(agents.roles ?? {}).flatMap(([role, settings]) => {
      const where = `agents.roles.${role}`;
      return [...unknownKeys(where, settings, ["enabled", ...ROLE_CHOICES, ...(agents.tools ?? [])]), ...choiceProblems(agents, where, settings ?? {})];
    }),
  ];
};

export const agentProblems = (agents, ci, projects = []) => {
  const jobs = agents.jobs ?? {};
  if (agents.model) return ["agents.model is now a server under agents.servers, used by agents.jobs"];
  return [
    ...new Set([
      ...serverProblems(agents),
      ...unknownKeys("agents.jobs", jobs, [DEFAULT, ...JOBS]),
      ...unknownKeys(`agents.jobs.${DEFAULT}`, jobs[DEFAULT], SHARED_SETTINGS),
      ...JOBS.flatMap((name) => unknownKeys(`agents.jobs.${name}`, jobs[name], SETTINGS)),
      ...Object.entries(jobs).flatMap(([name, job]) => amountProblems(`agents.jobs.${name}.max_usd`, job?.max_usd)),
      ...JOBS.flatMap((name) => useProblems(agents, name)),
      ...priceProblems(agents),
      ...roleProblems(agents, projects),
      ...amountProblems("agents.monthly_usd", agents.monthly_usd),
      ...(agents.monthly_usd && !ci?.agent?.records ? ["agents.monthly_usd needs ci.agent.records, which knows what was spent"] : []),
    ]),
  ];
};
