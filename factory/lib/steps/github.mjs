import { homedir } from "node:os";
import { readFileSync } from "node:fs";
import { probe } from "../facts.mjs";
import { isInstalled, slugOf, startAppCreation } from "../github-app.mjs";
import { labelsOf, rulesetOf } from "../github-setup.mjs";
import { changeFactoryFile } from "../setup.mjs";
import { coolifyAddress, deploySecretsOfMachine, githubSecrets, isLine, sourceOf } from "../secrets.mjs";
import { withValues } from "../factory-file.mjs";
import { checkToken } from "../services.mjs";
import { done, doneWhen, listOf, missing, optional } from "./state.mjs";

const GROUP = "GitHub";
const BOT_SECRETS = ["RELEASE_BOT_APP_ID", "RELEASE_BOT_PRIVATE_KEY"];
const WAIT_FOR_INSTALL = 120_000;
const LOOK_AGAIN = 3_000;

export const nameOf = ({ repository }) => `${repository.owner}/${repository.name}`;
const homePath = (answer) => answer.replace(/^~(?=\/)/, homedir());
const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));

const signIn = async ({ facts, run, prompt }) => {
  prompt.tell("The GitHub CLI opens your browser and shows a code to type there.\n");
  const args = facts.github.login ? ["auth", "refresh", "--scopes", "workflow"] : ["auth", "login", "--hostname", "github.com", "--web", "--git-protocol", "https", "--scopes", "workflow"];
  if (!run("gh", args)) throw new Error("The sign-in did not finish.");
  run("gh", ["auth", "setup-git"]);
};

const makeRepository = ({ facts, gh }, visibility) => {
  const name = nameOf(facts.config);
  gh.do(`repository ${name}`, ["repo", "create", name, `--${visibility}`]);
};

const createRepository = async (session) => {
  const { facts, prompt } = session;
  const name = nameOf(facts.config);
  const visibility = await prompt.chooseOne(
    `Who may see ${name}?`,
    [
      { value: "private", label: "Private: only you and the people you invite" },
      { value: "public", label: "Public: everyone" },
    ],
    "private",
    { help: "GitHub protects the main branch and scans the code for free only in public repositories; a private one needs a paid plan for that. You can switch later." },
  );
  makeRepository(session, visibility);
};

const createLabels = async ({ facts, gh }) => {
  const repository = `repos/${nameOf(facts.config)}`;
  for (const { name, color, description } of labelsOf(facts.config)) {
    const known = facts.github.labels.has(name);
    gh.send(`label ${name}`, known ? "PATCH" : "POST", known ? `${repository}/labels/${encodeURIComponent(name)}` : `${repository}/labels`, { name: known ? undefined : name, color, description });
  }
};

const createEnvironment = async ({ facts, gh }) => {
  const { environment } = facts.config.ci.deploy;
  gh.send(`environment ${environment}`, "PUT", `repos/${nameOf(facts.config)}/environments/${environment}`);
};

export const sendRules = async ({ facts, gh }) => {
  const ruleset = rulesetOf(facts.config);
  const rules = `repos/${nameOf(facts.config)}/rulesets`;
  const { text: id } = await probe("gh", ["api", rules, "--jq", `.[] | select(.name == "${ruleset.name}") | .id`]);
  gh.send(`rules of ${facts.config.repository.default_branch}`, id ? "PUT" : "POST", id ? `${rules}/${id}` : rules, ruleset);
};

export const protectBranch = async (session) => {
  const { facts, prompt } = session;
  const { repository } = facts.config;
  if (facts.github.areRulesPaid) {
    return prompt.tell("GitHub offers these rules for public repositories, and for private ones on a paid plan. The factory works without them; the release checks the pull request itself.");
  }
  prompt.tell(`From now on ${repository.default_branch} changes only through a pull request with green checks, and nobody can delete or rewrite it.\n`);
  if (!(await prompt.confirm(`Protect ${repository.default_branch}?`))) return undefined;
  return sendRules(session);
};

const sendSecret = ({ facts, gh }, name, value) => gh.do(`${name} is on GitHub`, ["secret", "set", name, "--repo", nameOf(facts.config)], value);

const createBot = async ({ facts, open, prompt }) => {
  const owner = await probe("gh", ["api", `users/${facts.config.repository.owner}`, "--jq", ".type"]);
  const creation = await startAppCreation(facts.config, { isOrganization: owner.text === "Organization" });
  try {
    prompt.tell("GitHub shows the finished App. Press Create GitHub App there; this window goes on by itself. Ctrl-C stops.\n");
    open(creation.address);
    return await creation.created;
  } finally {
    creation.stop();
  }
};

const enterBot = async ({ prompt }) => {
  const id = await prompt.ask("App id", { check: (text) => (/^\d+$/.test(text) ? "" : "Digits only."), help: "On the settings page of the App, under General." });
  const file = await prompt.ask("Private key file", { help: "The .pem file GitHub gave you under Private keys, for example ~/Downloads/my-bot.private-key.pem." });
  const key = readFileSync(homePath(file), "utf8");
  return { id: Number(id), key, slug: await slugOf(id, key) };
};

const installBot = async ({ open, prompt, facts }, { id, slug, key }) => {
  prompt.tell(`\nNow install it: choose Only select repositories and pick ${facts.config.repository.name}.\n`);
  open(`https://github.com/apps/${slug}/installations/new`);
  const end = Date.now() + WAIT_FOR_INSTALL;
  while (Date.now() < end) {
    if (await isInstalled(id, key, nameOf(facts.config))) return true;
    await wait(LOOK_AGAIN);
  }
  return false;
};

const setUpBot = async (session) => {
  const { facts, memory, prompt, root } = session;
  prompt.tell("GitHub does not let you approve your own pull request. The bot opens the pull requests of your agents, so you can press Approve.\n");
  let bot = { ...facts.bot, key: memory.readFile("release-bot.pem") };
  if (!bot.id) {
    const way = await prompt.chooseOne(
      "Release bot",
      [
        { value: "create", label: "Create it for me in the browser" },
        { value: "enter", label: "I have a GitHub App already" },
      ],
      "create",
      { help: "A GitHub App of your own, for this repository only. It may write code, pull requests and issues, and it receives no events." },
    );
    bot = await (way === "create" ? createBot : enterBot)(session);
    memory.writeFile("release-bot.pem", bot.key);
    memory.confirm("bot", { id: bot.id, slug: bot.slug });
  }
  if (!facts.bot.isInstalled && !(await installBot(session, bot))) prompt.tell("It is not installed yet. Come back to this step when it is.");
  sendSecret(session, "RELEASE_BOT_APP_ID", String(bot.id));
  sendSecret(session, "RELEASE_BOT_PRIVATE_KEY", bot.key);
  changeFactoryFile(root, (text) => withValues(text, "agents", { bot_login: bot.slug }));
  prompt.tell(`factory.yml knows ${bot.slug} as the author of agent pull requests.`);
};

const botStatus = ({ bot, github, raw }) => {
  const isKnown = BOT_SECRETS.every((name) => github.secrets?.has(name)) && Boolean(raw.agents?.bot_login);
  if (isKnown && (!bot.id || bot.isInstalled)) return done(raw.agents.bot_login);
  if (bot.id && !bot.isInstalled) return missing(`${bot.slug} is not installed on the repository`);
  return missing(bot.id ? "its keys are not on GitHub yet" : "you cannot approve what an agent opens without it");
};

const sentence = (text) => `${text[0].toUpperCase()}${text.slice(1)}.`;

const readLines = async (prompt, secret, suggestion) => {
  const typed = await prompt.ask(secret.name, {
    fallback: suggestion,
    help: `${sentence(secret.purpose)} Write KEY=VALUE, several separated by spaces. They end up in the page, so never a password. Empty: skip.`,
    check: (text) => (text === "" || text.split(/\s+/).every((pair) => /^[A-Za-z_]\w*=\S*$/.test(pair)) ? "" : "Write KEY=VALUE."),
  });
  return typed.split(/\s+/).filter(Boolean).join("\n");
};

const kubeconfig = async ({ prompt }) => {
  const context = await probe("kubectl", ["config", "current-context"]);
  const own = context.ok && (await prompt.confirm(`Send the access kubectl uses for ${context.text}?`, false, {
    help: "The release could then do everything you can in that cluster. Better: a kubeconfig of an account that may change its namespace only. Choose No to give that file.",
  }));
  if (own) return (await probe("kubectl", ["config", "view", "--raw", "--minify", "--flatten"])).text;
  const file = await prompt.ask("Kubeconfig file", { help: "Path of the file, for example ~/shop-deployer.yaml. Empty: skip for now." });
  return file && readFileSync(homePath(file), "utf8");
};

const apiAddress = ({ units }) => units.find((unit) => unit.role === "api" && unit.url)?.url ?? "";

const tryOut = (config, name, value) => checkToken(name, value, { repository: nameOf(config), coolifyUrl: coolifyAddress(config) });

const askToken = async ({ facts, open, prompt, run }, secret) => {
  const { page, how } = sourceOf(facts.config, secret.name);
  const isClaude = secret.name === "CLAUDE_CODE_OAUTH_TOKEN";
  if (how) prompt.tell(`${how}\n`);
  if (isClaude && facts.tools.some(({ id, state }) => id === "claude" && state === "ok") && prompt.isInteractive) run("claude", ["setup-token"]);
  if (page) open(page);
  for (;;) {
    const value = await prompt.secret(secret.name, { help: `${sentence(secret.purpose)} Paste it here. Empty: skip for now.` });
    if (!value) return "";
    const { problem, isChecked } = await tryOut(facts.config, secret.name, value);
    if (!problem) {
      prompt.say(isChecked ? "  It works." : "  It was not tried out here; the first release shows whether it works.");
      return value;
    }
    prompt.tell(`${problem}`);
  }
};

const valueOf = (session, secret) => {
  const { facts, prompt, memory } = session;
  const isRenewed = facts.github.secrets.has(secret.name);
  const kept = isRenewed ? "" : memory.given(secret.name);
  if (kept) return kept;
  if (secret.name === "KUBECONFIG") return kubeconfig(session);
  if (isBuildValue(secret.name)) return readLines(prompt, secret, apiAddress(facts.config) && `VITE_API_URL=${apiAddress(facts.config)}`);
  if (secret.name === "REGISTRY_USERNAME") return prompt.ask("Registry user", { fallback: facts.github.login, help: "The account that pushes the images." });
  return askToken(session, secret);
};

const SHORT_NAMES = {
  CLAUDE_CODE_OAUTH_TOKEN: "Key of the agent on GitHub",
  OPENAI_API_KEY: "Key of the agent on GitHub",
  CURSOR_API_KEY: "Key of the agent on GitHub",
  REPO_PAT: "Release token",
  DIGITALOCEAN_ACCESS_TOKEN: "DigitalOcean token",
  KUBECONFIG: "Access to the cluster",
  RAILWAY_TOKEN: "Railway token",
  COOLIFY_TOKEN: "Coolify token",
  EXPO_TOKEN: "Expo token",
  REGISTRY_USERNAME: "Registry user",
  REGISTRY_PASSWORD: "Registry password",
};

const isBuildValue = (name) => name.startsWith("BUILD_ENV_");

const isForThisMachine = (config, { name }) => deploySecretsOfMachine(config).some((secret) => secret.name === name);

const sendGiven = (secret) => async (session) => {
  const value = session.memory.given(secret.name);
  const { problem } = await tryOut(session.facts.config, secret.name, value);
  if (problem) throw new Error(problem);
  sendSecret(session, secret.name, value);
};

const givenSecret = ({ memory }, secret) =>
  isLine(secret) && memory.given(secret.name) ? { what: `send ${secret.name} to GitHub`, run: sendGiven(secret) } : undefined;

const secretStep = (facts, secret, { group = GROUP, needs = [] } = {}) => ({
  id: `secret-${secret.name}`,
  group,
  title: SHORT_NAMES[secret.name] ?? `Build values of ${secret.name.slice("BUILD_ENV_".length).toLowerCase().replaceAll("_", "-")}`,
  needs: ["repository-there", ...needs],
  status: () => {
    if (facts.github.secrets.has(secret.name)) return done(secret.name);
    return (secret.optional ? optional : missing)(`GitHub does not have ${secret.name}`);
  },
  apply: givenSecret(facts, secret),
  run: async (session) => {
    const value = await valueOf(session, secret);
    if (!value) return session.prompt.tell("Skipped for now.");
    if (isForThisMachine(facts.config, secret)) session.memory.keep(secret.name, value);
    return sendSecret(session, secret.name, value);
  },
});

export const buildValueSteps = (facts, group) => {
  const servedApi = facts.config.units.find((unit) => unit.role === "api" && !["none", "eas"].includes(unit.provider));
  const needs = servedApi ? [`services-${servedApi.provider}`] : [];
  return githubSecrets(facts.config)
    .filter(({ name }) => isBuildValue(name))
    .map((secret) => secretStep(facts, { ...secret, optional: !servedApi }, { group, needs }));
};

export const githubSteps = (facts) => {
  if (!facts.isCreated) return [];
  const { github, config } = facts;
  const absent = labelsOf(config).filter(({ name }) => !github.labels.has(name));
  return [
    {
      id: "sign-in",
      group: GROUP,
      title: "Sign in",
      needs: ["tool-gh"],
      status: () => {
        if (!github.login) return missing(github.problem || "gh is not signed in");
        return doneWhen(github.hasWorkflowRight, github.login, "gh may not push workflows yet");
      },
      run: signIn,
    },
    {
      id: "repository-there",
      group: GROUP,
      title: "Repository",
      needs: ["sign-in"],
      status: () => doneWhen(github.isThere, `${nameOf(config)}${github.isPrivate ? ", private" : ", public"}`, `${nameOf(config)} does not exist, or you cannot reach it`),
      run: async (session) => (github.isThere ? session.open(`https://github.com/${nameOf(config)}`) : createRepository(session)),
      apply: { what: `create ${nameOf(config)}, private`, run: (session) => makeRepository(session, "private") },
    },
    {
      id: "labels",
      group: GROUP,
      title: "Labels",
      needs: ["repository-there"],
      status: () => doneWhen(absent.length === 0, "all of them", listOf(absent.map(({ name }) => name))),
      run: createLabels,
      apply: { what: `create the labels ${absent.map(({ name }) => name).join(", ")}`, run: createLabels },
    },
    {
      id: "environment",
      group: GROUP,
      title: "Deploy environment",
      needs: ["repository-there"],
      status: () => doneWhen(github.hasEnvironment, config.ci.deploy.environment, `${config.ci.deploy.environment} does not exist`),
      run: createEnvironment,
      apply: { what: `create the environment ${config.ci.deploy.environment}`, run: createEnvironment },
    },
    { id: "bot", group: GROUP, title: "Release bot", needs: ["repository-there"], status: () => botStatus(facts), run: setUpBot },
    ...githubSecrets(config).filter(({ name }) => !BOT_SECRETS.includes(name) && !isBuildValue(name)).map((secret) => secretStep(facts, secret)),
  ];
};
