import path from "node:path";
import { NAME, PACKAGE } from "./config.mjs";
import { railway } from "./services.mjs";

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
  ai: { label: "AI assistant: your users chat with it, like a support helper", module: "ai" },
  requests: { label: "Business requests: your team asks for a change in a chat, agents open the pull request", module: "requests" },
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

const listed = (text) => text.split(/[\s,]+/).filter(Boolean);
const optionsOf = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label: label.label ?? label }));

export const askProduct = async (prompt, machine) => {
  prompt.section("The product");
  const name = await prompt.ask("Product name", {
    fallback: machine.repository.name.toLowerCase(),
    check: checkName,
    help: "The short name. Folders, images and packages start with it: shop gives code/shop/shop-api. Lower case, no spaces. Hard to change later.",
  });
  const title = await prompt.ask("Title", {
    fallback: name,
    check: checkTitle,
    help: "The name people read: on the pages, in the mobile app and in the README. For example Corner Shop.",
  });
  const basePackage = await prompt.ask("Package name", {
    fallback: `com.${name.replace(/-/g, "")}`,
    check: checkPackage,
    help: "Your domain, backwards. It is the root of the Kotlin packages and the id of the mobile app in the stores, where it can never change. For example com.acme.",
  });
  const description = await prompt.ask("One sentence about it", {
    help: "What the product does and for whom. It opens the README, and the agents read it to understand what they work on. Can stay empty.",
  });
  return { name, title, description, package: basePackage };
};

export const askRepository = async (prompt, machine) => {
  prompt.section("GitHub");
  const owner = await prompt.ask("Owner of the repository", {
    fallback: machine.repository.owner || machine.login,
    check: checkFilled,
    help: "Your GitHub user name or your organization: the first part of github.com/acme/shop. The images are stored under it too.",
  });
  const name = await prompt.ask("Name of the repository", {
    fallback: machine.repository.name || machine.product,
    check: checkFilled,
    help: "The second part of github.com/acme/shop. It does not have to exist yet: a later step creates it.",
  });
  const approvers = await prompt.ask("Who may release", {
    fallback: machine.login || owner,
    help: "GitHub logins, separated by commas. Only the Approve or Merge of these people starts a release; an agent can never do it.",
  });
  return { owner, name, approvers: listed(approvers) };
};

export const askAgents = async (prompt, machine) => {
  prompt.section("Coding agents");
  const tools = await prompt.chooseMany("Coding agents you use", optionsOf(TOOL_LABELS), machine.agentTools, {
    help: "Each one gets its own instructions, skills and safety hooks in this repository. The ones found on this machine are marked already.",
  });
  if (tools.length === 0) return { tools, ci_runner: NOT_YET, superpowers: false };
  const superpowers = await prompt.confirm("Use the Superpowers skills?", true, {
    help: "A free set of skills that makes an agent think first: it asks, writes a plan, and writes the test before the code.",
  });
  const runners = { ...Object.fromEntries(tools.map((tool) => [tool, TOOL_LABELS[tool]])), [NOT_YET]: "None" };
  const runner = await prompt.chooseOne("Agent that works on GitHub", optionsOf(runners), tools[0], {
    help: "It runs in GitHub Actions: takes issues labelled agent-ready, repairs red checks and sums up pull requests. It needs a key and uses your plan or credit.",
  });
  return { tools, ci_runner: runner, superpowers };
};

const askKubernetes = async (prompt, machine, product) => {
  const auth = await prompt.chooseOne(
    "Way into the cluster",
    [
      { value: "digitalocean", label: "DigitalOcean Kubernetes, with an API token" },
      { value: "kubeconfig", label: "Any cluster, with a kubeconfig" },
    ],
    machine.clusters.length > 0 ? "digitalocean" : "kubeconfig",
    { help: "How the release on GitHub signs in to your cluster. A kubeconfig is the file kubectl uses." },
  );
  const cluster = auth === "digitalocean" && {
    cluster: await prompt.ask("Name of the cluster", {
      fallback: machine.clusters[0],
      check: checkFilled,
      help: "As it is written on the Kubernetes page of DigitalOcean.",
    }),
  };
  const domain = await prompt.ask("Domain", {
    help: "The domain you own, like example.com. Every unit gets an address under it, such as shop-api.example.com. Empty: nothing is reachable from outside yet.",
  });
  const ingress = domain && {
    ingress_class: await prompt.ask("Ingress class", {
      fallback: "nginx",
      help: "The part of the cluster that lets traffic in. nginx is the usual one; kubectl get ingressclass shows yours.",
    }),
    cluster_issuer: await prompt.ask("Certificate issuer", {
      help: "Name of the cert-manager ClusterIssuer that makes the https certificates, often letsencrypt. Empty: you take care of https yourself.",
    }),
  };
  const namespace = await prompt.ask("Namespace", {
    fallback: product.name,
    check: checkName,
    help: "The folder inside the cluster that keeps this product apart from everything else. A later step creates it.",
  });
  return { provider: "kubernetes", auth, ...cluster, namespace, domain, ...ingress };
};

const environmentOf = async (prompt, vault) => {
  const token =
    vault.value("RAILWAY_TOKEN") ||
    (await prompt.secret("Railway project token", {
      help: "In your Railway project: Settings, Tokens, choose the production environment, Create. The release uses it to deploy. It stays on this machine and goes to GitHub as a secret. Empty: type the environment id instead.",
    }));
  if (!token) return "";
  try {
    const { environmentId } = await railway(token).place();
    vault.keep("RAILWAY_TOKEN", token);
    return environmentId;
  } catch (error) {
    prompt.tell(`  ${error.message}. Type the environment id instead.`);
    return "";
  }
};

const TARGET_QUESTIONS = {
  kubernetes: askKubernetes,
  railway: async (prompt, machine, product, vault) => ({
    provider: "railway",
    environment_id:
      (await environmentOf(prompt, vault)) ||
      (await prompt.ask("Railway environment id", {
        check: checkFilled,
        help: "Open the project on Railway: the address ends with environmentId= and this id.",
      })),
  }),
  coolify: async (prompt) => ({
    provider: "coolify",
    url: await prompt.ask("Address of your Coolify", {
      check: checkFilledUrl,
      help: "The page you open to manage Coolify, like https://coolify.example.com. GitHub has to be able to reach it.",
    }),
  }),
};

export const askTargets = async (prompt, machine, product, vault) => {
  prompt.section("Where it runs");
  const providers = await prompt.chooseMany("Deploy to", optionsOf(TARGET_LABELS), [], {
    help: "Where your product runs once it is released. You can mark several, or none and decide later.",
  });
  const targets = {};
  for (const provider of providers) targets[provider] = await TARGET_QUESTIONS[provider](prompt, machine, product, vault);
  if (providers.length === 0) return { targets, registry: { provider: "ghcr" } };
  const provider = await prompt.chooseOne(
    "Where the images live",
    [
      { value: "ghcr", label: "GitHub Container Registry (nothing to set up)" },
      { value: "digitalocean", label: "DigitalOcean Container Registry" },
      { value: "custom", label: "Another registry" },
    ],
    "ghcr",
    { help: "A release packs each unit into an image and stores it here; your servers fetch it from here." },
  );
  if (provider === "ghcr") return { targets, registry: { provider } };
  const prefix = await prompt.ask("Image prefix", {
    check: checkFilled,
    help: "Everything before the name of the image, like registry.digitalocean.com/acme.",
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

const askApps = async (prompt, targets, project) => {
  const answer = await prompt.ask("Names of the apps", {
    fallback: "web, admin",
    check: (text) => listed(text).map(checkName).find(Boolean) ?? "",
    help: "Separated by commas. Each one is a page of its own, released on its own, and all of them share one kernel. For example web for customers and admin for your team.",
  });
  const apps = [];
  for (const key of new Set(listed(answer))) apps.push({ key, ...(await askPlace(prompt, targets, `${project}-${key}`)) });
  return apps;
};

export const askProject = async (prompt, { product, targets, projects }, stack) => {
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
  if (stack === "react") return { ...project, apps: await askApps(prompt, targets, name) };
  if (stack !== "expo") return { ...project, ...(await askPlace(prompt, targets, name)) };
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

export const askProjects = async (prompt, { product, targets }, chosen = FIRST_STACKS) => {
  prompt.section("Projects");
  const projects = [];
  for (const stack of await chooseStacks(prompt, chosen)) projects.push(await askProject(prompt, { product, targets, projects }, stack));
  return projects;
};
