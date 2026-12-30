import { isDeepStrictEqual } from "node:util";
import { withUnitValues } from "./factory-file.mjs";
import { knownRoles } from "./jobs.mjs";
import { checkUrl } from "./checks.mjs";
import { READ, SESSION, WRITE } from "./connectors.mjs";
import { flow } from "./flow.mjs";
import { AGENTS, CONNECTORS, HOSTS, readPacks, REGISTRIES, STEPS, TARGETS } from "./plugins.mjs";
import { GUIDE, guideTo, IN_THE_STEPS, possibleOf, usualOf } from "./setting-guide.mjs";
import { load } from "../vendor/js-yaml.mjs";
import { valueAt, withPath } from "./yaml-edit.mjs";

export const KINDS = { TEXT: "text", NUMBER: "number", SWITCH: "switch", CHOICE: "choice", CHOICES: "choices", LIST: "list", LINES: "lines", FIXED: "fixed" };
const NOBODY = "none";
const NEEDED = "This one is needed.";

const isWhole = (value) => Number.isInteger(value);
const isListOfTexts = (value) => Array.isArray(value) && value.every((one) => typeof one === "string" && one.trim());

const CHECKS = {
  [KINDS.TEXT]: ({ check = () => "" }, value) => (typeof value === "string" ? check(value) : "Text is needed."),
  [KINDS.NUMBER]: ({ least = 1, most = Infinity, optional }, value) => {
    if (optional && value === "") return "";
    return isWhole(value) && value >= least && value <= most ? "" : `A whole number, ${least}${most < Infinity ? ` to ${most}` : " or more"}${optional ? ", or nothing" : ""}.`;
  },
  [KINDS.SWITCH]: (field, value) => (typeof value === "boolean" ? "" : "On or off."),
  [KINDS.CHOICE]: ({ options }, value) => (options.some((option) => option.value === value) ? "" : "Choose one of the list."),
  [KINDS.CHOICES]: ({ options }, value) => (Array.isArray(value) && value.every((one) => options.some((option) => option.value === one)) ? "" : "Choose from the list."),
  [KINDS.LIST]: (field, value) => (isListOfTexts(value) ? "" : "A list of names."),
  [KINDS.LINES]: (field, value) => (isListOfTexts(value) ? "" : "One on each line."),
  [KINDS.FIXED]: (field, value) => (value === field.value ? "" : field.where),
};

const optionsOf = (names) => names.map((value) => ({ value, label: value }));
const titlesOf = (plugins) => plugins.map(({ name, title, help }) => ({ value: name, label: title ?? name, ...(help && { help }) }));
const namesIn = (options) => options.map(({ value, label }) => (value === label ? value : `${value || "empty"} (${label})`)).join(", ");

const explained = (path, more) => {
  const guide = guideTo(path);
  return {
    label: guide.title,
    help: guide.about,
    path,
    possible: more.options ? namesIn(more.options) : possibleOf({ ...guide, ...more }),
    usually: usualOf(guide),
    ...(guide.unit && { unit: guide.unit }),
    ...(guide.least !== undefined && { least: guide.least }),
    ...(guide.most !== undefined && { most: guide.most }),
    ...more,
  };
};

const setting = (path, kind, more = {}) => ({ id: path, keys: path.split("."), kind, ...explained(path, more) });

const NAMES = {
  "repository.host": () => namesIn(titlesOf(HOSTS)),
  "registry.provider": () => namesIn(titlesOf(REGISTRIES)),
  targets: () => `a name you choose, and under it one of these providers: ${namesIn(titlesOf(TARGETS))}`,
};

const fixed = (path) => setting(path, KINDS.FIXED, { where: guideTo(path).where, isInSteps: guideTo(path).where === IN_THE_STEPS, ...(NAMES[path] && { possible: NAMES[path]() }) });

const kindOf = ({ values = "", options, usual }, value) => {
  if (options) return KINDS.CHOICE;
  if (typeof value === "boolean") return KINDS.SWITCH;
  if (typeof value === "number") return KINDS.NUMBER;
  if (Array.isArray(value)) return values.includes("one on each line") ? KINDS.LINES : KINDS.LIST;
  return typeof (value ?? usual) === "string" ? KINDS.TEXT : undefined;
};

const guideOptions = ({ options }, value) => {
  const known = Object.entries(options).map(([name, label]) => ({ value: name, label }));
  return known.some((option) => option.value === value) || value === undefined ? known : [...known, { value, label: value }];
};

const needed = ({ values = "" }) => (values.includes("empty") ? {} : { check: (text) => (text ? "" : NEEDED) });

const plain = (path, { valueOf }, more = {}) => {
  const guide = guideTo(path);
  if (guide.where) return fixed(path);
  const value = valueOf(path);
  const kind = kindOf(guide, value);
  return setting(path, kind, { ...(kind === KINDS.CHOICE && { options: guideOptions(guide, value) }), ...(kind === KINDS.TEXT && needed(guide)), ...more });
};

const CONDITIONS = {
  "ci.mobile": ({ hasMobile }) => hasMobile,
  "ci.dependabot": ({ host }) => host === "github",
  "ci.security.code_scanning": ({ host }) => host === "github",
  "ci.toolchains.java": ({ stacks }) => stacks.includes("kotlin"),
  "ci.toolchains.java_distribution": ({ stacks }) => stacks.includes("kotlin"),
  "ci.toolchains.python": ({ stacks }) => stacks.includes("python"),
  "ci.branches.request_prefix": ({ hasRequests }) => hasRequests,
  "ci.release.request_paths": ({ hasRequests }) => hasRequests,
  "ci.release.request_extra_paths": ({ hasRequests }) => hasRequests,
};

const isUsed = (path, about) => Object.entries(CONDITIONS).every(([place, isMet]) => (path !== place && !path.startsWith(`${place}.`)) || isMet(about));

const under = (about, ...places) =>
  Object.keys(GUIDE)
    .filter((path) => !path.includes("*") && places.some((place) => path === place || path.startsWith(`${place}.`)))
    .filter((path) => isUsed(path, about))
    .map((path) => plain(path, about));

const withRest = (main, rest) => [...main, ...rest.filter(({ id }) => main.every((field) => field.id !== id)).map((field) => ({ ...field, isExtra: true }))];

const used = (about, paths) => paths.filter((path) => isUsed(path, about)).map((path) => plain(path, about));

const productGroup = () => ({
  id: "product",
  title: "Product",
  help: "What people and agents read about it, where its code is kept and who may release it.",
  fields: withRest(
    [setting("product.title", KINDS.TEXT, { check: (text) => (text ? "" : NEEDED) }), setting("product.description", KINDS.TEXT), setting("repository.approvers", KINDS.LIST)],
    [
      ...["product.name", "product.package", "repository.host", "repository.address", "repository.owner", "repository.name"].map(fixed),
      setting("repository.default_branch", KINDS.TEXT, { check: (text) => (text ? "" : NEEDED) }),
      ...["registry.provider", "registry.image_prefix", "targets", "projects", "version"].map(fixed),
    ],
  ),
});

const agentGroup = ({ tools }) => {
  const inUse = AGENTS.filter(({ name }) => tools.includes(name));
  return {
    id: "agents",
    title: "AI tools",
    help: "The AI tools your team works with, and what they may cost.",
    fields: withRest(
      [
        setting("agents.tools", KINDS.CHOICES, { options: titlesOf(AGENTS) }),
        setting("agents.ci_runner", KINDS.CHOICE, { options: [...titlesOf(inUse), { value: NOBODY, label: "Nobody" }] }),
        ...inUse.map(({ name, title }) => setting(`agents.models.${name}`, KINDS.TEXT, { label: `Model of ${title}` })),
        ...(inUse.some(({ stops_at_cost: isStopping }) => isStopping) ? [setting("agents.jobs.default.max_usd", KINDS.NUMBER, { optional: true, isRemovable: true })] : []),
        setting("agents.monthly_usd", KINDS.NUMBER, { optional: true, isRemovable: true }),
        ...(inUse.some(({ trims_history: isTrimming }) => isTrimming) ? [setting("agents.history_days", KINDS.NUMBER)] : []),
      ],
      [setting("agents.bot_login", KINDS.TEXT), ...["agents.servers", "agents.jobs", "agents.prices"].map(fixed)],
    ),
  };
};

const ABOUT = {
  analyst: "Asks what is unclear in a request",
  planner: "Writes the spec and the plan",
  architect: "Checks the plan before any code exists",
  verifier: "Runs the checks and looks at the program",
  security: "Reads a change the way an attacker would",
  challenger: "Tries to prove serious findings wrong",
  release: "Writes the pull request",
  reviewer: "One for each project, written for its stack",
};

const teamGroup = ({ tools, roles }) => ({
  id: "team",
  title: "Agent team",
  help: "Turn agents on and off, or let one work with another tool, so that other eyes look at the change.",
  table: { rows: "Agent", columns: ["On", "Tool", "Model"] },
  fields: roles.flatMap((role) => {
    const row = { value: role, label: role, help: ABOUT[role] };
    return [
      setting(`agents.roles.${role}.enabled`, KINDS.SWITCH, { label: `${role}: on`, row, column: "On", usual: true }),
      setting(`agents.roles.${role}.tool`, KINDS.CHOICE, { label: `${role}: tool`, row, isRemovable: true, column: "Tool", options: [{ value: "", label: "The one in use" }, ...titlesOf(AGENTS.filter(({ name }) => tools.includes(name)))] }),
      setting(`agents.roles.${role}.model`, KINDS.TEXT, { label: `${role}: model`, row, isRemovable: true, column: "Model", hint: "only with a tool of its own" }),
    ];
  }),
});

const accessOptions = ({ write }) => [{ value: "", label: "No access" }, { value: READ, label: "May read" }, ...(write ? [{ value: WRITE, label: "May read and write" }] : [])];

const sharingNote = (tools) => {
  const names = AGENTS.filter(({ name, shares_connectors: isSharing }) => isSharing && tools.includes(name)).map(({ title }) => title);
  return names.length === 0 ? "" : `${names.join(" and ")} cannot tell agents apart: there, every agent may do what the session may do.`;
};

const connectorGroup = ({ roles, tools }) => ({
  id: "services",
  title: "Services",
  help: ["Which agent may look things up in the services your team uses, or write there.", sharingNote(tools)].filter(Boolean).join(" "),
  table: { rows: "Agent", columns: CONNECTORS.map(({ title }) => title) },
  fields: [SESSION, ...roles].flatMap((who) =>
    CONNECTORS.map((connector) =>
      setting(`agents.connectors.${connector.name}.${who}`, KINDS.CHOICE, {
        label: `${connector.title}: ${who}`,
        row: { value: who, label: who, help: who === SESSION ? "The agent you talk to" : ABOUT[who] },
        column: connector.title,
        isRemovable: true,
        options: accessOptions(connector),
      }),
    ),
  ),
});

const skillGroup = () => ({
  id: "skills",
  title: "Skills",
  help: "Know-how other people keep up to date. Every agent gets the same ones.",
  fields: [setting("agents.skill_packs", KINDS.CHOICES, { options: titlesOf(readPacks()) })],
});

const unitSetting = ({ name, project, app }, key, more) => ({
  id: `unit.${name}.${key}`,
  part: { project, app, key },
  ...explained(`projects.*.${key}`, more),
  label: `${name}: ${more.column}`,
  row: { value: name, label: name },
  ...more,
});

const unitGroup = ({ units, targets }) => ({
  id: "units",
  title: "Projects",
  help: "Where each part runs and where people open it. After a release the factory looks at this address.",
  table: { rows: "Part", columns: ["Runs on", "Public address"] },
  fields: units.flatMap((unit) => [
    unitSetting(unit, "target", { kind: KINDS.CHOICE, column: "Runs on", options: optionsOf([...new Set([...targets, NOBODY, unit.target])]) }),
    unitSetting(unit, "url", { kind: KINDS.TEXT, column: "Public address", check: checkUrl }),
  ]),
});

const checkGroup = (about) => ({
  id: "checks",
  title: "Checks",
  help: "What happens to a change before it becomes part of the product.",
  fields: withRest(
    [setting("ci.steps", KINDS.CHOICES, { options: titlesOf(STEPS) }), ...used(about, ["ci.pull_requests.full_tests_on", "ci.security.code_scanning"])],
    under(about, "ci.pull_requests", "ci.risk", "ci.flows", "ci.security"),
  ),
});

const helperGroup = (about) => ({
  id: "helpers",
  title: "Work on its own",
  help: "What agents and the factory do while nobody watches, and where they stop.",
  fields: withRest(
    used(about, ["ci.repair.max_attempts", "ci.retro.enabled", "ci.agent.records", "ci.dependabot.enabled", "ci.dependabot.interval"]),
    under(about, "ci.repair", "ci.agent", "ci.dependabot", "ci.review", "ci.digest"),
  ),
});

const releaseGroup = (about) => ({
  id: "release",
  title: "Release",
  help: "How carefully a new version goes to your users, and when it is taken back.",
  fields: withRest(
    used(about, ["ci.deploy.scan_severity", "ci.deploy.rollout_timeout_seconds", "ci.smoke.attempts", "ci.watch.attempts", "ci.watch.delay_seconds", "ci.mobile.rollout_percent"]),
    under(about, "ci.release", "ci.deploy", "ci.smoke", "ci.watch"),
  ),
});

const nameGroup = (about) => ({
  id: "names",
  title: "Names and versions",
  help: "How commits, branches and labels are called, and which versions the checks use. Most teams never change this.",
  fields: under(about, "ci.commits", "ci.branches", "ci.labels", "ci.runners", "ci.toolchains"),
});

const GROUPS = [productGroup, unitGroup, agentGroup, teamGroup, connectorGroup, skillGroup, checkGroup, helperGroup, releaseGroup, nameGroup];

const aboutOf = (raw, config) => ({
  valueOf: (path) => valueAt(raw, path.split(".")) ?? valueAt(config, path.split(".")) ?? guideTo(path).usual,
  host: config.repository.host,
  stacks: config.projects.map(({ stack }) => stack),
  hasMobile: config.units.some(({ role }) => role === "mobile"),
  hasRequests: config.projects.some(({ stack }) => stack === "requests"),
  tools: config.agents.tools,
  roles: knownRoles([]),
  units: config.units.filter(({ role }) => role !== "mobile"),
  targets: Object.keys(config.targets),
});

const EMPTY = { [KINDS.TEXT]: "", [KINDS.NUMBER]: "", [KINDS.SWITCH]: false, [KINDS.CHOICE]: "", [KINDS.CHOICES]: [], [KINDS.LIST]: [], [KINDS.LINES]: [], [KINDS.FIXED]: "" };

const isNothing = (value) => value === undefined || value === null || (typeof value === "object" && Object.keys(value).length === 0);

const fixedText = (value) => {
  if (isNothing(value)) return "";
  if (Array.isArray(value)) return value.map(flow).join("\n");
  return typeof value === "object" ? Object.entries(value).map(([key, inner]) => `${key}: ${flow(inner)}`).join("\n") : String(value);
};

const valueOf = (field, raw, config) => {
  if (field.part) return config.units.find(({ project, app }) => project === field.part.project && app === field.part.app)[field.part.key];
  if (field.kind === KINDS.FIXED) return fixedText(valueAt(raw, field.keys));
  return valueAt(raw, field.keys) ?? valueAt(config, field.keys) ?? field.usual ?? EMPTY[field.kind];
};

export const settingsOf = (raw, config) => {
  const about = aboutOf(raw, config);
  return GROUPS.map((group) => group(about))
    .filter(({ fields }) => fields.length > 0)
    .map((group) => ({ ...group, fields: group.fields.map((field) => ({ ...field, value: valueOf(field, raw, config) })) }));
};

export const fieldsOf = (groups) => groups.flatMap(({ fields }) => fields);

export const problemOf = (field, value) => CHECKS[field.kind](field, value);

const withField = (text, { part, keys, isRemovable }, value) => {
  if (part) return withUnitValues(text, part, { [part.key]: value });
  return withPath(text, keys, isRemovable && value === "" ? undefined : value);
};

const withoutEmptyConnectors = (text) => {
  const granted = Object.entries(load(text).agents?.connectors ?? {});
  return granted.filter(([, grants]) => Object.keys(grants ?? {}).length === 0).reduce((known, [name]) => withPath(known, ["agents", "connectors", name], undefined), text);
};

export const settingsProblems = (fields, changes) =>
  Object.entries(changes).flatMap(([id, value]) => {
    const field = fields.find((candidate) => candidate.id === id);
    const problem = field ? problemOf(field, value) : "There is no such setting.";
    return problem ? [`${field?.label ?? id}: ${problem}`] : [];
  });

export const withSettings = (text, fields, changes) =>
  withoutEmptyConnectors(fields.filter(({ id, value }) => id in changes && !isDeepStrictEqual(changes[id], value)).reduce((known, field) => withField(known, field, changes[field.id]), text));
