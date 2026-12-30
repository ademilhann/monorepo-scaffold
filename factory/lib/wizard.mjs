import path from "node:path";
import { checkFilled, checkFilledUrl, checkName, checkUrl, matching } from "./checks.mjs";
import { PACKAGE, packsFor } from "./config.mjs";
import { askOwnSkills } from "./own-skills.mjs";
import { usualGrants, worksWith } from "./connectors.mjs";
import { AGENTS, CONNECTORS, DATABASES, HOSTS, isPrefixNeeded, PROVIDERS, readPacks, REGISTRIES, TARGETS } from "./plugins.mjs";
import { SETUPS } from "./target-setups.mjs";

const TITLE = /^[\p{L}\p{N}][\p{L}\p{N} .-]*$/u;
const TOOL_LABELS = Object.fromEntries(AGENTS.map(({ name, title }) => [name, title]));
const STACKS = {
  kotlin: { label: "API in Kotlin (Spring Boot)", module: "api" },
  go: { label: "API in Go", module: "api" },
  node: { label: "API in Node.js (TypeScript)", module: "api" },
  python: { label: "API in Python", module: "api" },
  react: { label: "UI in React: one shared kernel, any number of apps", module: "ui" },
  expo: { label: "Mobile app (Expo, React Native)", module: "mobile" },
  ai: { label: "AI assistant: your users chat with it, like a support helper", module: "ai" },
  requests: { label: "Business requests: your team asks for a change in a chat, agents open the pull request", module: "requests" },
  custom: { label: "Something else: only the contract", module: "service" },
};
const FIRST_STACKS = ["kotlin", "react", "expo", "ai"];
const NOT_YET = "none";

const checkPackage = matching(PACKAGE, "At least two parts, like com.acme.");
const checkTitle = matching(TITLE, "Letters, digits, spaces, dots and dashes.");

const listed = (text) => text.split(/[\s,]+/).filter(Boolean);
const choicesOf = (plugins) => plugins.map(({ name, title }) => ({ value: name, label: title }));
const helpedChoicesOf = (plugins) => plugins.map(({ name, title, help }) => ({ value: name, short: title, label: help ? `${title}: ${help}` : title }));
const optionsOf = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label: label.label ?? label }));

export const SIMPLE = "simple";
const EVERY_QUESTION = "all";

export const askWay = (prompt) =>
  prompt.chooseOne(
    "How do you want to set it up?",
    [
      { value: SIMPLE, short: "Suggest everything", label: "Suggest everything: you answer a few questions about your product" },
      { value: EVERY_QUESTION, short: "Ask me everything", label: "Ask me everything: you pick every technology yourself" },
    ],
    SIMPLE,
    { help: "Take the first one when you are not a developer, or not sure. You see the whole choice before anything is created, and can change most of it later." },
  );

export const askProduct = async (prompt, machine) => {
  prompt.section("The product");
  const title = await prompt.ask("What is your product called?", {
    fallback: titleFrom(machine.repository.name),
    check: checkTitle,
    isYours: true,
    help: "The name people read on every page. For example Corner Shop. You can change it later.",
  });
  const name = await prompt.ask("Short name", {
    fallback: nameFrom(title) || machine.repository.name.toLowerCase(),
    check: checkName,
    help: "Folders and files start with it: shop gives code/shop/shop-api. Lower case, no spaces. Hard to change later.",
  });
  const basePackage = await prompt.ask("Package name", {
    fallback: `com.${name.replace(/-/g, "")}`,
    check: checkPackage,
    help: "Your web address, backwards: acme.com becomes com.acme. Names inside the code start with it, and app stores know your app by it, where it can never change. No web address yet? Take the suggestion.",
  });
  const description = await prompt.ask("What does it do? One sentence", {
    isYours: true,
    help: "What it does and for whom, for example: neighbours order bread and pick it up in the morning. The coding agents read it to understand what they work on. Can stay empty.",
  });
  return { name, title, description, package: basePackage };
};

const LETTERS = { ı: "i", ø: "o", ł: "l", đ: "d", ß: "ss", æ: "ae", œ: "oe" };

export const nameFrom = (title) =>
  title
    .toLowerCase()
    .replace(/[ıøłđßæœ]/g, (letter) => LETTERS[letter])
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[-0-9]+|-+$/g, "");

const titleFrom = (name) => name.split(/[-_]+/).filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");

const askAddress = async (prompt, { called, settings }, known) => {
  if (settings.address.values) return "";
  const address = await prompt.ask(`Address of ${called}`, {
    fallback: known || settings.address.default,
    check: checkFilledUrl,
    help: `Keep it for ${settings.address.default.replace("https://", "")}, or write the address of your own server, like https://git.acme.example.`,
  });
  return address === settings.address.default ? "" : address;
};

export const askRepository = async (prompt, machine) => {
  prompt.section("Where the code lives");
  const known = machine.repository;
  const name = await prompt.chooseOne("Where is the code kept?", choicesOf(HOSTS), known.host || "github", {
    help: "A website that keeps the code and its history, runs the checks and starts the release. You need an account there. You can change it later: the workflows are generated again for the other one.",
  });
  const host = HOSTS.find((candidate) => candidate.name === name);
  const isSame = name === known.host;
  const address = await askAddress(prompt, host, isSame ? known.address : "");
  const login = name === "github" ? machine.login : "";
  const owner = await prompt.ask("Owner of the repository", {
    fallback: (isSame && known.owner) || login,
    check: checkFilled,
    help: `Your ${host.called} user name, or your ${host.group}: the first part of the address of the repository, before its name. The images are stored under it too.`,
  });
  const repository = await prompt.ask("Name of the repository", {
    fallback: known.name || machine.product,
    check: checkFilled,
    help: "The last part of its address. It does not have to exist yet: a later step creates it.",
  });
  const approvers = await prompt.ask("Who may release", {
    fallback: login || owner,
    help: `${host.called} logins, separated by commas. Only the Approve or Merge of these people starts a release; an agent can never do it.`,
  });
  return { host: name, address, owner, name: repository, approvers: listed(approvers) };
};

const askConnectors = async (prompt, tools, known) => {
  const offered = CONNECTORS.filter((connector) => tools.some((tool) => worksWith(connector, tool)));
  const names = await prompt.chooseMany("Services your agents may read", helpedChoicesOf(offered), Object.keys(known), {
    help: "Everybody signs in with their own account the first time. Agents only read there, and those on the server reach none. factory.yml says which agent reaches what.",
  });
  return Object.fromEntries(offered.filter(({ name }) => names.includes(name)).map((connector) => [connector.name, known[connector.name] ?? usualGrants(connector)]));
};

export const askAgents = async (prompt, machine, { host = "github" } = {}, connected = {}) => {
  prompt.section("Coding agents");
  const tools = await prompt.chooseMany("Which AI writes the code?", optionsOf(TOOL_LABELS), machine.agentTools, {
    isNeeded: true,
    help: "A coding agent: an AI that reads and writes code when you ask it to. Mark the one you use; one is enough. Only what you mark comes into your product, and you can add another one later.",
  });
  if (tools.length === 0) return { tools, ci_runner: NOT_YET, connectors: {} };
  const runners = { ...Object.fromEntries(tools.map((tool) => [tool, TOOL_LABELS[tool]])), [NOT_YET]: "None" };
  const runner = await prompt.chooseOne("Which one works on its own, on the server?", optionsOf(runners), tools[0], {
    help: `${HOSTS.find(({ name }) => name === host).agent_work} It needs a key and uses your plan or credit.`,
  });
  return { tools, ci_runner: runner, connectors: await askConnectors(prompt, tools, connected) };
};

export const askTargets = async (prompt, machine, { product, repository, vault, bring = async () => {} }) => {
  const { registry: usual } = HOSTS.find(({ name }) => name === (repository.host ?? "github"));
  prompt.section("Where it runs");
  const providers = await prompt.chooseMany("Deploy to", choicesOf(TARGETS), [], {
    help: "Where your product runs once it is released, so that other people can open it. Not sure? Mark none: everything works on your computer, and you can decide later.",
  });
  const targets = {};
  await bring(providers.map((provider) => `factory/plugins/targets/${provider}`));
  for (const provider of providers) targets[provider] = await SETUPS[provider].ask(prompt, machine, product, vault);
  if (providers.length === 0) return { targets, registry: { provider: usual } };
  const provider = await prompt.chooseOne(
    "Where the images live",
    choicesOf(REGISTRIES),
    usual,
    { help: "A release packs each unit into an image and stores it here; your servers fetch it from here." },
  );
  const registry = REGISTRIES.find(({ name }) => name === provider);
  if (!isPrefixNeeded(registry, repository)) return { targets, registry: { provider } };
  const prefix = await prompt.ask("Image prefix", {
    check: checkFilled,
    help: `Everything before the name of the image, like ${registry.settings.image_prefix.example}.`,
  });
  return { targets, registry: { provider, image_prefix: prefix } };
};

const addressOf = (target, name) => (target?.domain ? `https://${name}.${target.domain}` : "");

export const askPlace = async (prompt, targets, name) => {
  const names = Object.keys(targets);
  if (names.length === 0) return {};
  const target =
    names.length === 1
      ? names[0]
      : await prompt.chooseOne(`Where ${name} runs`, [...names, NOT_YET].map((value) => ({ value, label: value })), names[0], {
          help: "One of the places you chose. none: it is built and tested, but not deployed.",
        });
  if (target === NOT_YET) return { target };
  const url = await prompt.ask(`Public address of ${name}`, {
    fallback: addressOf(targets[target], name),
    check: checkUrl,
    help: "Where people open it. After a release the factory looks here, and takes the release back when nothing answers. Empty: none yet, and nobody watches it.",
  });
  return { target, ...(url && { url }) };
};

const askApps = async (prompt, targets, project, isSimple) => {
  const answer = await prompt.ask("Names of the apps", {
    fallback: isSimple ? "web" : "web, admin",
    check: (text) => listed(text).map(checkName).find(Boolean) ?? "",
    help: "Separated by commas. Each one is a page of its own, released on its own, and all of them share one kernel. For example web for customers and admin for your team.",
  });
  const apps = [];
  for (const key of new Set(listed(answer))) apps.push({ key, ...(await askPlace(prompt, targets, `${project}-${key}`)) });
  return apps;
};

const withDefaultFirst = (plugins, usual) => [...plugins].sort((one, other) => (other.name === usual) - (one.name === usual));

const PORTALS = {
  ai: { model: "Model that answers your users", database: "Database that keeps the conversations" },
  requests: { model: "Model that talks to your team", database: "Database of the portal" },
};

const USUAL = { model: "claude", database: "postgres" };

const askPortal = async (prompt, stack, runner) => {
  const questions = PORTALS[stack];
  if (!questions) return {};
  const isAgentMissing = stack === "requests" && runner === NOT_YET;
  const providers = withDefaultFirst(PROVIDERS, USUAL.model).filter((provider) => !isAgentMissing || provider.builds_itself);
  const model =
    providers.length === 1
      ? providers[0].name
      : await prompt.chooseOne(questions.model, helpedChoicesOf(providers), USUAL.model, {
          help: stack === "requests" ? "It asks the questions and writes the summary. With Claude, Claude also writes the code. With another one your agent on the server does." : "make init-doctor asks for its key. You can change it later in factory.yml.",
        });
  const database = await prompt.chooseOne(questions.database, helpedChoicesOf(withDefaultFirst(DATABASES, USUAL.database)), USUAL.database, {
    help: "make init-doctor asks for its address. On your machine it runs without one.",
  });
  return { ...(model !== USUAL.model && { model }), ...(database !== USUAL.database && { database }) };
};

export const askProject = async (prompt, { product, targets, projects, runner = NOT_YET, isSimple = false }, stack) => {
  prompt.section(STACKS[stack].label.split(":")[0]);
  const taken = projects.map((project) => project.name);
  const fallback = taken.includes(`${product.name}-${STACKS[stack].module}`) ? "" : STACKS[stack].module;
  const module = await prompt.ask("Module name", {
    fallback,
    check: (text) => checkName(text) || (taken.includes(`${product.name}-${text}`) ? "This name is taken." : ""),
    help: `The project becomes ${product.name}-<module>, in the folder code/${product.name}/${product.name}-<module>. Name it after its job, like ${STACKS[stack].module} or orders.`,
  });
  const name = `${product.name}-${module}`;
  const project = { name, stack, path: path.posix.join("code", product.name, name) };
  if (stack === "react") return { ...project, apps: await askApps(prompt, targets, name, isSimple) };
  if (stack !== "expo") return { ...project, ...(await askPortal(prompt, stack, runner)), ...(await askPlace(prompt, targets, name)) };
  const kernels = projects.filter((candidate) => candidate.stack === "react").map((candidate) => candidate.name);
  if (kernels.length === 0) return project;
  const shared =
    kernels.length === 1
      ? kernels[0]
      : await prompt.chooseOne("UI project it shares code with", kernels.map((value) => ({ value, label: value })), kernels[0], {
          help: "The mobile app uses the models and rules of this UI project, so you write them once.",
        });
  return { ...project, shares_with: shared };
};

export const chooseStacks = async (prompt, chosen = []) => {
  const picked = await prompt.chooseMany("What you want to build", optionsOf(STACKS), chosen, {
    help: "Every one starts as a running Hello World with tests and a pipeline. make add-project adds more at any time.",
  });
  return Object.keys(STACKS).filter((stack) => picked.includes(stack));
};

const KINDS_OF_PRODUCT = {
  web: { label: "A website or a web app: pages in the browser, and the server behind them", stacks: ["node", "react"] },
  mobile: { label: "A mobile app for iPhone and Android, and the server behind it", stacks: ["node", "react", "expo"] },
  ai: { label: "An AI assistant: your users chat with it, like a support helper", stacks: ["ai"] },
  requests: { label: "A chat where your team asks for changes, and agents make them", stacks: ["requests"] },
};

const chooseKinds = async (prompt) => {
  const kinds = await prompt.chooseMany("What do you want to build?", optionsOf(KINDS_OF_PRODUCT), ["web"], {
    isYours: true,
    help: "Mark one or more. Each one starts as a small page that already runs, with its tests. You can add more at any time.",
  });
  const wanted = new Set(kinds.flatMap((kind) => KINDS_OF_PRODUCT[kind].stacks));
  return Object.keys(STACKS).filter((stack) => wanted.has(stack));
};

export const askProjects = async (prompt, { product, targets, runner, isSimple = false }, chosen = FIRST_STACKS) => {
  prompt.section("Projects");
  const projects = [];
  const stacks = await (isSimple ? chooseKinds(prompt) : chooseStacks(prompt, chosen));
  for (const stack of stacks) projects.push(await askProject(prompt, { product, targets, projects, runner, isSimple }, stack));
  return projects;
};

const OWN_SKILLS = "own";

export const askSkills = async (prompt, { root, projects, chosen = packsFor(projects) }) => {
  prompt.section("Skills");
  const packs = readPacks().sort((one, other) => chosen.includes(other.name) - chosen.includes(one.name));
  const options = [...packs.map(({ name, title, help }) => ({ value: name, short: title, label: help ? `${title}: ${help}` : title })), { value: OWN_SKILLS, short: "my own", label: "Skills of my own, from a Git address or a folder" }];
  const picked = await prompt.chooseMany("Skills your agents get", options, chosen, {
    help: "Know-how other people keep up to date, on top of the skills of the factory. What fits your projects is marked already.",
  });
  const known = picked.filter((name) => name !== OWN_SKILLS);
  return picked.includes(OWN_SKILLS) ? [...new Set([...known, ...(await askOwnSkills(prompt, root, known))])] : known;
};
