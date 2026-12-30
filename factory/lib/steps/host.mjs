import { readFileSync } from "node:fs";
import { homePath } from "../env-file.mjs";
import { hostSetupOf } from "../host-setups.mjs";
import { openLabelsOf } from "../labels.mjs";
import { describeSecret } from "../plugins.mjs";
import { probe } from "../probe.mjs";
import { nameOf } from "../repository.mjs";
import { deploySecretsOfMachine, hostSecrets, isLine, sourceOf } from "../secrets.mjs";
import { checkToken } from "../services.mjs";
import { done, doneWhen, listOf, missing, optional } from "./state.mjs";

const PRIVATE = "private";

const sendSecret = ({ facts, ...session }, name, value) => hostSetupOf(facts.config).sendSecret({ facts, ...session }, name, value);

export const sendRules = (session) => hostSetupOf(session.facts.config).sendRules(session);

const createRepository = async (session) => {
  const { facts, prompt } = session;
  const name = nameOf(facts.config);
  const { VISIBILITY_HELP, createRepository: create } = hostSetupOf(facts.config);
  const visibility = await prompt.chooseOne(
    `Who may see ${name}?`,
    [
      { value: PRIVATE, label: "Private: only you and the people you invite" },
      { value: "public", label: "Public: everyone" },
    ],
    PRIVATE,
    { help: VISIBILITY_HELP },
  );
  await create(session, visibility);
};

const createLabels = async (session) => {
  const { config, host } = session.facts;
  for (const label of openLabelsOf(config, host.labels)) await hostSetupOf(config).sendLabel(session, label, { isKnown: host.labels.has(label.name) });
};

export const protectBranch = async (session) => {
  const { facts, prompt } = session;
  const { repository } = facts.config;
  if (facts.host.areRulesPaid) {
    return prompt.tell(hostSetupOf(facts.config).PAID_RULES);
  }
  prompt.tell(`From now on ${repository.default_branch} changes only through a pull request with green checks, and nobody can delete or rewrite it.\n`);
  if (!(await prompt.confirm(`Protect ${repository.default_branch}?`))) return undefined;
  return sendRules(session);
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

const tryOut = (config, name, value) => checkToken(name, value, { config, targets: config.targets });

const askToken = async ({ facts, open, prompt, run }, secret) => {
  const { page, how } = sourceOf(facts.config, secret.name);
  const isClaude = secret.name === "CLAUDE_CODE_OAUTH_TOKEN";
  if (how) prompt.tell(`${how}\n`);
  if (isClaude && facts.tools.some(({ id, state }) => id === "claude" && state === "ok") && prompt.isTerminal) run("claude", ["setup-token"]);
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
  const isRenewed = facts.host.secrets.has(secret.name);
  const kept = isRenewed ? "" : memory.given(secret.name);
  if (kept) return kept;
  if (secret.name === "KUBECONFIG") return kubeconfig(session);
  if (isBuildValue(secret.name)) return readLines(prompt, secret, apiAddress(facts.config) && `VITE_API_URL=${apiAddress(facts.config)}`);
  if (secret.name === "REGISTRY_USERNAME") return prompt.ask("Registry user", { fallback: facts.host.login, help: "The account that pushes the images." });
  return askToken(session, secret);
};

const SHORT_NAMES = {
  EXPO_TOKEN: "Expo token",
};

const titleOf = (config, name) => SHORT_NAMES[name] ?? describeSecret(config, name).title;

const isBuildValue = (name) => name.startsWith("BUILD_ENV_");

const isForThisMachine = (config, { name }) => deploySecretsOfMachine(config).some((secret) => secret.name === name);

const sendGiven = (secret) => async (session) => {
  const value = session.memory.given(secret.name);
  const { problem } = await tryOut(session.facts.config, secret.name, value);
  if (problem) throw new Error(problem);
  await sendSecret(session, secret.name, value);
};

const givenSecret = ({ config, memory }, secret) =>
  isLine(secret) && memory.given(secret.name) ? { what: `send ${secret.name} to ${hostSetupOf(config).NAME}`, run: sendGiven(secret) } : undefined;

const secretStep = (facts, secret, { group = hostSetupOf(facts.config).NAME, needs = [] } = {}) => ({
  id: `secret-${secret.name}`,
  group,
  title: titleOf(facts.config, secret.name) || `Build values of ${secret.name.slice("BUILD_ENV_".length).toLowerCase().replaceAll("_", "-")}`,
  needs: ["repository-there", ...needs],
  status: () => {
    if (facts.host.secrets.has(secret.name)) return done(secret.name);
    return (secret.optional && !givenSecret(facts, secret) ? optional : missing)(`${hostSetupOf(facts.config).NAME} does not have ${secret.name}`);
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
  return hostSecrets(facts.config)
    .filter(({ name }) => isBuildValue(name))
    .map((secret) => secretStep(facts, { ...secret, optional: !servedApi }, { group, needs }));
};

const isAsked = (secret) => !secret.made_here && !isBuildValue(secret.name);

export const hostSteps = (facts) => {
  if (!facts.isCreated) return [];
  const { host, config } = facts;
  const setup = hostSetupOf(config);
  const open = openLabelsOf(config, host.labels);
  const isNewLabel = open.some(({ name }) => !host.labels.has(name));
  return [
    {
      id: "sign-in",
      title: "Sign in",
      needs: setup.SIGN_IN_NEEDS,
      status: () => setup.signInStatus(host),
      run: setup.signIn,
    },
    {
      id: "repository-there",
      title: "Repository",
      needs: ["sign-in"],
      status: () => doneWhen(host.isThere, `${nameOf(config)}${host.isPrivate ? ", private" : ", public"}`, `${nameOf(config)} does not exist, or you cannot reach it`),
      run: async (session) => (host.isThere ? session.open(`${config.repository.address}/${nameOf(config)}`) : createRepository(session)),
      apply: { what: `create ${nameOf(config)}, private`, run: (session) => setup.createRepository(session, PRIVATE) },
    },
    {
      id: "labels",
      isAutomatic: true,
      title: "Labels",
      needs: ["repository-there"],
      status: () => doneWhen(open.length === 0, "all of them", listOf(open.map(({ name }) => name))),
      run: createLabels,
      apply: { kind: isNewLabel ? "create" : "change", what: `labels ${open.map(({ name }) => name).join(", ")}`, run: createLabels },
    },
    ...setup.steps(facts),
    ...hostSecrets(config).filter(isAsked).map((secret) => secretStep(facts, secret)),
  ].map((step) => ({ group: setup.NAME, ...step }));
};
