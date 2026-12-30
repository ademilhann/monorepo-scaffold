import { readFileSync } from "node:fs";
import { homePath } from "../../../lib/env-file.mjs";
import { withValues } from "../../../lib/factory-file.mjs";
import { bearer, requestJson } from "../../../lib/http.mjs";
import { labelStatesOf } from "../../../lib/labels.mjs";
import { linesOf, probe } from "../../../lib/probe.mjs";
import { nameOf } from "../../../lib/repository.mjs";
import { changeFactoryFile } from "../../../lib/setup.mjs";
import { done, doneWhen, missing, optional } from "../../../lib/steps/state.mjs";
import { isInstalled, slugOf, startAppCreation } from "./app.mjs";
import { doRulesDiffer, rulesetOf } from "./rules.mjs";

const API = "https://api.github.com";
const NEEDS_UPGRADE = /upgrade to|make this repository public/i;
const BOT_SECRETS = ["RELEASE_BOT_APP_ID", "RELEASE_BOT_PRIVATE_KEY"];

export const SIGN_IN_NEEDS = ["tool-gh"];
export const VISIBILITY_HELP = "GitHub protects the main branch and scans the code for free only in public repositories; a private one needs a paid plan for that. You can switch later.";
export const PAID_RULES = "GitHub offers these rules for public repositories, and for private ones on a paid plan. The factory works without them; the release checks the pull request itself.";

const repositoryToken = async (token, { config }) => {
  const { permissions } = await requestJson(`${API}/repos/${nameOf(config)}`, { headers: bearer(token) });
  if (!permissions?.push) throw Object.assign(new Error("no right to push"), { status: 403 });
};

export const tokenChecks = { REPO_PAT: repositoryToken };

export const gitEnvironment = () => ({});

const NOT_SIGNED_IN = { login: "", problem: "", hasWorkflowRight: false, isThere: false, secrets: new Set(), labels: new Map() };

export const signInFrom = ({ ok, text, problem }) => {
  const [head, body = ""] = text.split(/\r?\n\r?\n/, 2);
  if (!ok) return { login: "", problem: /connect|resolve|timed? ?out|ENOENT/i.test(problem) ? problem.split("\n")[0] : "" };
  const scopes = /^x-oauth-scopes: *(.*)$/im.exec(head)?.[1].trim();
  return { login: JSON.parse(body).login, problem: "", hasWorkflowRight: !scopes || scopes.split(/, */).includes("workflow") };
};

const ONLY_OWN_ACTIONS = "local_only";

export const actionsFrom = ({ ok, text }) => {
  const [enabled, allowed] = text.split("\t");
  return { isKnown: ok, isOn: ok && enabled === "true" && allowed !== ONLY_OWN_ACTIONS };
};

const readGithub = async (config) => {
  const signIn = signInFrom(await probe("gh", ["api", "--include", "user"]));
  if (!signIn.login) return { ...NOT_SIGNED_IN, ...signIn };
  const repository = `repos/${config.repository.owner}/${config.repository.name}`;
  const list = (place, filter) => probe("gh", ["api", `${repository}${place}`, "--jq", filter]);
  const [there, secrets, labels, rules, environment, actions] = await Promise.all([
    list("", "[.private, .permissions.admin] | @csv"),
    list("/actions/secrets?per_page=100", ".secrets[].name"),
    list("/labels?per_page=100", ".[] | {name, color, description} | tojson"),
    list("/rulesets", ".[] | [.id, .name] | @tsv"),
    list(`/environments/${config.ci.deploy.environment}`, ".name"),
    list("/actions/permissions", '[.enabled, .allowed_actions // "all"] | @tsv'),
  ]);
  const [ruleId] = linesOf(rules).map((line) => line.split("\t")).find(([, name]) => name === rulesetOf(config).name) ?? [];
  const ruleset = ruleId ? await list(`/rulesets/${ruleId}`, "tojson") : { ok: false };
  return {
    ...signIn,
    isThere: there.ok,
    isPrivate: there.text.startsWith("true"),
    secrets: new Set(linesOf(secrets)),
    labels: labelStatesOf(linesOf(labels).map((line) => JSON.parse(line))),
    hasRules: Boolean(ruleId),
    doRulesDiffer: ruleset.ok && doRulesDiffer(config, JSON.parse(ruleset.text)),
    areRulesPaid: !rules.ok && NEEDS_UPGRADE.test(rules.problem),
    hasEnvironment: environment.ok,
    actions: actionsFrom(actions),
  };
};

const readBot = async (config, memory) => {
  const { bot } = memory.read().confirmed;
  const key = memory.readFile("release-bot.pem");
  if (!bot || !key) return { id: "", slug: "", isInstalled: false };
  return { ...bot, isInstalled: await isInstalled(bot.id, key, `${config.repository.owner}/${config.repository.name}`) };
};

export const read = async (config, memory) => {
  const [github, bot] = await Promise.all([readGithub(config), readBot(config, memory)]);
  return { ...github, bot };
};

export const signInStatus = (host) => (host.login ? doneWhen(host.hasWorkflowRight, host.login, "gh may not push workflows yet") : missing(host.problem || "gh is not signed in"));

const WAIT_FOR_INSTALL = 120_000;
const LOOK_AGAIN = 3_000;

const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));

export const signIn = async ({ facts, run, prompt }) => {
  prompt.tell("The GitHub CLI opens your browser and shows a code to type there.\n");
  const args = facts.host.login ? ["auth", "refresh", "--hostname", "github.com", "--scopes", "workflow"] : ["auth", "login", "--hostname", "github.com", "--web", "--git-protocol", "https", "--scopes", "workflow"];
  if (!run("gh", args)) throw new Error("The sign-in did not finish.");
  run("gh", ["auth", "setup-git"]);
};

export const createRepository = async ({ facts, gh }, visibility) => {
  const name = nameOf(facts.config);
  gh.do(`repository ${name}`, ["repo", "create", name, `--${visibility}`]);
};

const createEnvironment = async ({ facts, gh }) => {
  const { environment } = facts.config.ci.deploy;
  gh.send(`environment ${environment}`, "PUT", `repos/${nameOf(facts.config)}/environments/${environment}`);
};

const turnActionsOn = async ({ facts, gh }) =>
  gh.send("GitHub Actions are on", "PUT", `repos/${nameOf(facts.config)}/actions/permissions`, { enabled: true, allowed_actions: "all" });

const actionsStatus = ({ isKnown, isOn } = {}) => (isKnown ? doneWhen(isOn, "on", "off, so nothing is checked and nothing is released") : optional("only an administrator of the repository can see whether they are on"));

export const sendRules = async ({ facts, gh }) => {
  const ruleset = rulesetOf(facts.config);
  const rules = `repos/${nameOf(facts.config)}/rulesets`;
  const { text: id } = await probe("gh", ["api", rules, "--jq", `.[] | select(.name == "${ruleset.name}") | .id`]);
  gh.send(`rules of ${facts.config.repository.default_branch}`, id ? "PUT" : "POST", id ? `${rules}/${id}` : rules, ruleset);
};

export const sendSecret = async ({ facts, gh }, name, value) => gh.do(`${name} is on GitHub`, ["secret", "set", name, "--repo", nameOf(facts.config)], value);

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
  await sendSecret(session, "RELEASE_BOT_APP_ID", String(bot.id));
  await sendSecret(session, "RELEASE_BOT_PRIVATE_KEY", bot.key);
  await changeFactoryFile(root, (text) => withValues(text, "agents", { bot_login: bot.slug }));
  prompt.tell(`factory.yml knows ${bot.slug} as the author of agent pull requests.`);
};

const botStatus = ({ bot, host, raw }) => {
  const isKnown = BOT_SECRETS.every((name) => host.secrets?.has(name)) && Boolean(raw.agents?.bot_login);
  if (isKnown && (!bot.id || bot.isInstalled)) return done(raw.agents.bot_login);
  if (bot.id && !bot.isInstalled) return missing(`${bot.slug} is not installed on the repository`);
  return missing(bot.id ? "its keys are not on GitHub yet" : "you cannot approve what an agent opens without it");
};

export const sendLabel = async ({ facts, gh }, { name, color, description }, { isKnown }) => {
  const labels = `repos/${nameOf(facts.config)}/labels`;
  if (isKnown) gh.send(`label ${name}`, "PATCH", `${labels}/${encodeURIComponent(name)}`, { color, description });
  else gh.send(`label ${name}`, "POST", labels, { name, color, description });
};

export const openRequest = async ({ facts, gh }, { base, branch, title, body }) =>
  gh.do("pull request", ["pr", "create", "--repo", nameOf(facts.config), "--base", base, "--head", branch, "--title", title, "--body", body]);

export const licenseText = async (kind) => {
  const { ok, text } = await probe("gh", ["api", `licenses/${kind}`, "--jq", ".body"]);
  return ok ? text : "";
};

export const steps = (facts) => {
  const { environment } = facts.config.ci.deploy;
  return [
    {
      id: "actions",
      title: "GitHub Actions",
      isAutomatic: true,
      needs: ["repository-there"],
      status: () => actionsStatus(facts.host.actions),
      run: turnActionsOn,
      apply: { kind: "change", what: "turn GitHub Actions on", run: turnActionsOn },
    },
    {
      id: "environment",
      isAutomatic: true,
      title: "Deploy environment",
      needs: ["repository-there"],
      status: () => doneWhen(facts.host.hasEnvironment, environment, `${environment} does not exist`),
      run: createEnvironment,
      apply: { what: `create the environment ${environment}`, run: createEnvironment },
    },
    { id: "bot", title: "Release bot", needs: ["repository-there"], status: () => botStatus(facts), run: setUpBot },
  ];
};
