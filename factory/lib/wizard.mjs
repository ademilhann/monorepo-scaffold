import path from "node:path";
import { AGENT_TOOLS, NAME, PACKAGE } from "./config.mjs";

const TITLE = /^[\p{L}\p{N}][\p{L}\p{N} .-]*$/u;
const TOOL_LABELS = { claude: "Claude Code", codex: "Codex", cursor: "Cursor" };
const TARGET_LABELS = { kubernetes: "Kubernetes", railway: "Railway", coolify: "Coolify" };
const STACKS = {
  kotlin: { label: "API in Kotlin (Spring Boot)", module: "api" },
  go: { label: "API in Go", module: "api" },
  node: { label: "API in Node.js (TypeScript)", module: "api" },
  python: { label: "API in Python", module: "api" },
  react: { label: "UI in React: one shared kernel, any number of apps", module: "ui" },
  expo: { label: "Mobile app (Expo, React Native)", module: "mobile" },
  ai: { label: "AI assistant (Go server with a React chat)", module: "ai" },
  requests: { label: "Business requests: people ask in a chat, agents open the pull request", module: "requests" },
  custom: { label: "Something else: only the contract", module: "service" },
};
const FIRST_STACKS = ["kotlin", "react", "expo", "ai"];
const NOT_YET = "none";

const matching = (pattern, hint) => (text) => (pattern.test(text) ? "" : hint);
const checkName = matching(NAME, "Lower case letters, digits and dashes, starting with a letter.");
const checkPackage = matching(PACKAGE, "At least two parts, like com.acme.");
const checkTitle = matching(TITLE, "Letters, digits, spaces, dots and dashes.");
const checkFilled = (text) => (text ? "" : "This one is needed.");
const checkUrl = (text) => (text === "" || /^https?:\/\/\S+$/.test(text) ? "" : "An address starting with https://, or nothing.");
const checkFilledUrl = (text) => checkFilled(text) || checkUrl(text);

const optionsOf = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label: label.label ?? label }));

const askProduct = async (prompt, machine) => {
  prompt.say("\nThe product\n");
  const name = await prompt.ask("Product name, used in folders, images and package names", {
    fallback: machine.repository.name.toLowerCase(),
    check: checkName,
  });
  const title = await prompt.ask("Title people see", { fallback: name, check: checkTitle });
  const basePackage = await prompt.ask("Package name", { fallback: `com.${name.replace(/-/g, "")}`, check: checkPackage });
  return { name, title, description: await prompt.ask("One sentence about it"), package: basePackage };
};

const askRepository = async (prompt, machine) => {
  prompt.say("\nGitHub\n");
  const owner = await prompt.ask("Owner of the repository (user or organization)", {
    fallback: machine.repository.owner || machine.login,
    check: checkFilled,
  });
  const name = await prompt.ask("Name of the repository", { fallback: machine.repository.name, check: checkFilled });
  const approvers = await prompt.ask("Logins whose Approve or Merge starts a release, separated by commas", {
    fallback: machine.login || owner,
  });
  return { owner, name, approvers: approvers.split(/[\s,]+/).filter(Boolean) };
};

const askAgents = async (prompt, machine) => {
  prompt.say("\nCoding agents\n");
  const tools = await prompt.chooseMany(
    "Which coding agents do you use? The ones found on this machine are preselected.",
    optionsOf(TOOL_LABELS),
    machine.agentTools,
  );
  if (tools.length === 0) return { tools, ci_runner: NOT_YET, superpowers: false };
  const superpowers = await prompt.confirm("Use the Superpowers skills (brainstorming, plans, test first)?");
  const runners = { ...Object.fromEntries(tools.map((tool) => [tool, TOOL_LABELS[tool]])), [NOT_YET]: "No agent in CI" };
  const runner = await prompt.chooseOne("Which one works in CI on issues, red checks and reviews?", optionsOf(runners), tools[0]);
  const bot = await prompt.ask("Login of the GitHub App that opens agent pull requests (empty: set it up later)");
  return { tools, ci_runner: runner, bot_login: bot.replace(/\[bot\]$/, ""), superpowers };
};

const askKubernetes = async (prompt, machine, product) => {
  const auth = await prompt.chooseOne(
    "How does the release reach the cluster?",
    [
      { value: "digitalocean", label: "DigitalOcean Kubernetes, with an API token" },
      { value: "kubeconfig", label: "Any cluster, with a kubeconfig" },
    ],
    machine.clusters.length > 0 ? "digitalocean" : "kubeconfig",
  );
  const cluster = auth === "digitalocean" && {
    cluster: await prompt.ask("Name of the cluster", { fallback: machine.clusters[0], check: checkFilled }),
  };
  const domain = await prompt.ask("Domain of the addresses, like example.com (empty: no ingress)");
  const ingress = domain && {
    ingress_class: await prompt.ask("Ingress class", { fallback: "nginx" }),
    cluster_issuer: await prompt.ask("cert-manager issuer for TLS (empty: none)"),
  };
  const namespace = await prompt.ask("Namespace", { fallback: product.name, check: checkName });
  return { provider: "kubernetes", auth, ...cluster, namespace, domain, ...ingress };
};

const TARGET_QUESTIONS = {
  kubernetes: askKubernetes,
  railway: async (prompt) => ({
    provider: "railway",
    environment_id: await prompt.ask("Railway environment id (the address of the project page ends with it)", { check: checkFilled }),
  }),
  coolify: async (prompt) => ({
    provider: "coolify",
    url: await prompt.ask("Address of your Coolify", { check: checkFilledUrl }),
  }),
};

const askTargets = async (prompt, machine, product) => {
  prompt.say("\nWhere it runs\n");
  const providers = await prompt.chooseMany("Deploy to? You can choose several, or none for now.", optionsOf(TARGET_LABELS));
  const targets = {};
  for (const provider of providers) targets[provider] = await TARGET_QUESTIONS[provider](prompt, machine, product);
  if (providers.length === 0) return { targets, registry: { provider: "ghcr" } };
  const provider = await prompt.chooseOne(
    "Where do the images live?",
    [
      { value: "ghcr", label: "GitHub Container Registry" },
      { value: "digitalocean", label: "DigitalOcean Container Registry" },
      { value: "custom", label: "Another registry" },
    ],
    "ghcr",
  );
  if (provider === "ghcr") return { targets, registry: { provider } };
  const prefix = await prompt.ask("Everything before the image name, like registry.example.com/team", { check: checkFilled });
  return { targets, registry: { provider, image_prefix: prefix } };
};

const addressOf = (target, name) => (target?.domain ? `https://${name}.${target.domain}` : "");

const askPlace = async (prompt, targets, name) => {
  const names = Object.keys(targets);
  if (names.length === 0) return {};
  const target =
    names.length === 1
      ? names[0]
      : await prompt.chooseOne(`Where does ${name} run?`, [...names, NOT_YET].map((value) => ({ value, label: value })), names[0]);
  if (target === NOT_YET) return { target };
  const url = await prompt.ask(`Public address of ${name} (empty: none yet)`, {
    fallback: addressOf(targets[target], name),
    check: checkUrl,
  });
  const service =
    targets[target].provider === "kubernetes" ? "" : await prompt.ask(`Id of the ${target} service of ${name} (empty: fill in later)`);
  return { target, ...(url && { url }), ...(service && { service_id: service }) };
};

const askApps = async (prompt, targets, project) => {
  const answer = await prompt.ask("Names of the apps, separated by commas", {
    fallback: "web, admin",
    check: (text) => text.split(/[\s,]+/).filter(Boolean).map(checkName).find(Boolean) ?? "",
  });
  const apps = [];
  for (const key of new Set(answer.split(/[\s,]+/).filter(Boolean))) {
    apps.push({ key, ...(await askPlace(prompt, targets, `${project}-${key}`)) });
  }
  return apps;
};

export const askProject = async (prompt, { product, targets, projects }, stack) => {
  prompt.say(`\n${STACKS[stack].label}\n`);
  const taken = projects.map((project) => project.name);
  const fallback = taken.includes(`${product.name}-${STACKS[stack].module}`) ? "" : STACKS[stack].module;
  const module = await prompt.ask(`Module name (the project becomes ${product.name}-<module>)`, {
    fallback,
    check: (text) => checkName(text) || (taken.includes(`${product.name}-${text}`) ? "This name is taken." : ""),
  });
  const name = `${product.name}-${module}`;
  const project = { name, stack, path: path.posix.join("code", product.name, name) };
  if (stack === "react") return { ...project, apps: await askApps(prompt, targets, name) };
  if (stack !== "expo") return { ...project, ...(await askPlace(prompt, targets, name)) };
  const kernels = projects.filter((candidate) => candidate.stack === "react").map((candidate) => candidate.name);
  if (kernels.length === 0) return project;
  const shared =
    kernels.length === 1
      ? kernels[0]
      : await prompt.chooseOne("Whose kernel does it share?", kernels.map((value) => ({ value, label: value })), kernels[0]);
  return { ...project, shares_with: shared };
};

export const chooseStacks = async (prompt, chosen = []) => {
  const picked = await prompt.chooseMany("What do you want to build? Every project starts as a running Hello World.", optionsOf(STACKS), chosen);
  return Object.keys(STACKS).filter((stack) => picked.includes(stack));
};

export const askEverything = async (prompt, machine) => {
  const product = await askProduct(prompt, machine);
  const repository = await askRepository(prompt, machine);
  const agents = await askAgents(prompt, machine);
  const { targets, registry } = await askTargets(prompt, machine, product);
  prompt.say("\nProjects\n");
  const projects = [];
  for (const stack of await chooseStacks(prompt, FIRST_STACKS)) {
    projects.push(await askProject(prompt, { product, targets, projects }, stack));
  }
  return { product, repository, agents, registry, targets, projects };
};
