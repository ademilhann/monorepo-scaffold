import { labelStatesOf } from "../../../lib/labels.mjs";
import { agentSecretNames, describeSecret } from "../../../lib/plugins.mjs";
import { nameOf } from "../../../lib/repository.mjs";
import { done, doneWhen, listOf, missing, optional } from "../../../lib/steps/state.mjs";
import { gitlabWith } from "./api.mjs";
import { openProtectionsOf, openSettingsOf, settingsOf } from "./rules.mjs";

const TOKEN = "GITLAB_TOKEN";
const REFUSED = 401;
const TRIGGER = "software factory";
const HIDDEN_PART = "trigger";
const WITH_COLOR = /^#/;
const MASKABLE = /^[\w+/=@:.~-]{8,}$/;
const NOT_THERE = { login: "", problem: "", isThere: false, secrets: new Set(), labels: new Map(), openSettings: [], openProtections: [], bot: { id: "", slug: "" } };

export const SIGN_IN_NEEDS = [];
export const VISIBILITY_HELP = "Everything the factory needs is part of the free edition, for private projects too. You can switch later.";

const permitted = async (token, { config }) => {
  const gitlab = gitlabWith(config, token);
  await gitlab.send("GET", "/user");
};

export const tokenChecks = { [TOKEN]: permitted };

const gitlabOf = ({ facts, memory }) => gitlabWith(facts.config, memory.given(TOKEN));

export const gitEnvironment = ({ repository }, memory) => {
  const token = memory.given(TOKEN);
  if (!token) return {};
  return {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `http.${repository.address}/.extraHeader`,
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`oauth2:${token}`).toString("base64")}`,
  };
};

const hookAddress = (gitlab, id, branch) => `${gitlab.root}/projects/${id}/ref/${encodeURIComponent(branch)}/trigger/pipeline`;

const isOurHook = (hook, address) => hook.url.startsWith(`${address}?`);

const hearsEverything = (hook) => hook.merge_requests_events && hook.deployment_events && hook.alert_status !== "disabled";

const readProject = async (gitlab, config, project) => {
  const [variables, labels, branches, hooks] = await Promise.all(["/variables", "/labels", "/protected_branches", "/hooks"].map((place) => gitlab.list(place)));
  const openProtections = openProtectionsOf(config, branches);
  const { default_branch: main } = config.repository;
  return {
    isThere: true,
    isPrivate: project.visibility !== "public",
    secrets: new Set(variables.map(({ key }) => key)),
    labels: labelStatesOf(labels.map(({ name, color, description }) => ({ name, color: color.toLowerCase().replace(WITH_COLOR, ""), description }))),
    openSettings: openSettingsOf(project),
    openProtections,
    hasRules: !openProtections.some(({ name, isKnown }) => name === main && !isKnown),
    doRulesDiffer: openProtections.length > 0,
    areRulesPaid: false,
    hasEvents: hooks.some((hook) => isOurHook(hook, hookAddress(gitlab, project.id, main)) && hearsEverything(hook)),
  };
};

const problemOf = (error, { repository }) => {
  if (error.status === REFUSED) return `${repository.address} refused ${TOKEN}`;
  return error.status ? `${error.message}; ${TOKEN} needs the scope api and a maintainer as its owner` : `${repository.address} cannot be reached`;
};

export const read = async (config, memory) => {
  const token = memory.given(TOKEN);
  if (!token) return NOT_THERE;
  const gitlab = gitlabWith(config, token);
  try {
    const [{ username: login }, project] = await Promise.all([gitlab.send("GET", "/user"), gitlab.findProject()]);
    return { ...NOT_THERE, login, ...(project && (await readProject(gitlab, config, project))) };
  } catch (error) {
    return { ...NOT_THERE, problem: problemOf(error, config) };
  }
};

export const signInStatus = ({ login, problem }) => (login ? done(login) : missing(problem || `${TOKEN} is not in gitlab.env yet`));

export const signIn = async ({ facts, memory, open, prompt }) => {
  const { page, how } = describeSecret(facts.config, TOKEN);
  prompt.tell(`${how}\n`);
  open(page);
  for (;;) {
    const token = await prompt.secret(TOKEN, { help: "It sets the project up from here, and the pipeline merges and releases with it. It is kept in gitlab.env, which git ignores. Empty: skip for now." });
    if (!token) return prompt.tell("Skipped for now.");
    try {
      await permitted(token, facts);
      return memory.keepForHost(TOKEN, token);
    } catch (error) {
      prompt.tell(problemOf(error, facts.config));
    }
  }
};

const reported = async ({ prompt }, what, attempt) => {
  try {
    await attempt;
  } catch (error) {
    throw new Error(`${what}: ${error.message}`);
  }
  prompt.done(what);
};

export const createRepository = async (session, visibility) => {
  const { facts } = session;
  const { owner, name } = facts.config.repository;
  const gitlab = gitlabOf(session);
  const group = owner === facts.host.login ? undefined : await gitlab.find(`/groups/${encodeURIComponent(owner)}`);
  if (owner !== facts.host.login && !group) throw new Error(`there is no group ${owner}, or ${facts.host.login} cannot see it`);
  return reported(session, `project ${nameOf(facts.config)}`, gitlab.send("POST", "/projects", { name, path: name, visibility, ...(group && { namespace_id: group.id }) }));
};

export const sendLabel = (session, { name, color, description }, { isKnown }) => {
  const [method, place] = isKnown ? ["PUT", `/labels/${encodeURIComponent(name)}`] : ["POST", "/labels"];
  return reported(session, `label ${name}`, gitlabOf(session).inProject(method, place, { ...(!isKnown && { name }), color: `#${color}`, description }));
};

const isUsedBeforeMerge = (config, name) => agentSecretNames(config).includes(name) || name.startsWith("BUILD_ENV_");

export const sendSecret = (session, name, value) => {
  const { config, host } = session.facts;
  const variable = { value, protected: !isUsedBeforeMerge(config, name), masked: MASKABLE.test(value), raw: true };
  const [method, place, body] = host.secrets.has(name) ? ["PUT", `/variables/${name}`, variable] : ["POST", "/variables", { key: name, ...variable }];
  return reported(session, `${name} is on GitLab`, gitlabOf(session).inProject(method, place, body));
};

const sendProtection = async (gitlab, { name, push, merge, isKnown }) => {
  if (isKnown) await gitlab.inProject("DELETE", `/protected_branches/${encodeURIComponent(name)}`);
  await gitlab.inProject("POST", "/protected_branches", { name, push_access_level: push, merge_access_level: merge, allow_force_push: false });
};

export const sendRules = async (session) => {
  const { config } = session.facts;
  const gitlab = gitlabOf(session);
  for (const rule of openProtectionsOf(config, await gitlab.list("/protected_branches"))) await reported(session, `rules of ${rule.name}`, sendProtection(gitlab, rule));
};

const sendSettings = (session) => reported(session, "settings of the project", gitlabOf(session).inProject("PUT", "", settingsOf()));

const connectEvents = async (session) => {
  const { default_branch: main } = session.facts.config.repository;
  const gitlab = gitlabOf(session);
  const { id } = await gitlab.findProject();
  const address = hookAddress(gitlab, id, main);
  const ours = (await gitlab.list("/hooks")).filter((hook) => isOurHook(hook, address));
  const { token } = await gitlab.inProject("POST", "/triggers", { description: TRIGGER });
  const hook = {
    url: `${address}?token={${HIDDEN_PART}}`,
    url_variables: [{ key: HIDDEN_PART, value: token }],
    push_events: false,
    merge_requests_events: true,
    deployment_events: true,
  };
  await reported(session, "events reach the pipeline", gitlab.inProject("POST", "/hooks", hook));
  for (const { id: old } of ours) await gitlab.inProject("DELETE", `/hooks/${old}`);
};

export const openRequest = async (session, { base, branch, title, body }) => {
  const request = { source_branch: branch, target_branch: base, title, description: body };
  await reported(session, "merge request", gitlabOf(session).inProject("POST", "/merge_requests", request));
};

export const licenseText = async (kind, config, memory) => (await gitlabWith(config, memory.given(TOKEN)).find(`/templates/licenses/${kind}`))?.content ?? "";

const OUT_OF_REACH = [
  { id: "mobile", title: "Mobile releases", isNeeded: ({ units }) => units.some(({ role }) => role === "mobile"), why: "stores and updates are released by the GitHub workflows only" },
  { id: "agent-work", title: "Agent on issues and red checks", isNeeded: ({ agents }) => agents.ci_runner !== "none", why: "on GitLab the agent writes in merge requests, but takes no issue and repairs no check" },
  { id: "requests", title: "Business requests", isNeeded: ({ projects }) => projects.some(({ stack }) => stack === "requests"), why: "the portal opens its pull requests through a GitHub App" },
  { id: "updates", title: "Dependency updates", isNeeded: () => true, why: "GitLab has no Dependabot; Renovate does this job" },
];

const limitSteps = ({ config }) =>
  OUT_OF_REACH.filter(({ isNeeded }) => isNeeded(config)).map(({ id, title, why }) => ({
    id: `limit-${id}`,
    title,
    isOutOfReach: true,
    status: () => optional(why),
    run: async ({ prompt }) => prompt.tell(`${why}. doc/guide/gitlab.md says more.`),
  }));

export const steps = (facts) => [
  {
    id: "settings",
    isAutomatic: true,
    title: "Merge settings",
    needs: ["repository-there"],
    status: () => doneWhen(facts.host.isThere && facts.host.openSettings.length === 0, "squash, with green checks only", listOf(facts.host.openSettings) || "after the project is there"),
    run: sendSettings,
    apply: { kind: facts.host.isThere ? "change" : "create", what: "squash every merge request, merge with green checks only", run: sendSettings },
  },
  {
    id: "events",
    isAutomatic: true,
    title: "Events",
    needs: ["repository-there"],
    status: () => doneWhen(facts.host.hasEvents, "approvals start the release", "an approval does not start a release yet"),
    run: connectEvents,
    apply: { what: "a webhook that starts the pipeline when somebody approves", run: connectEvents },
  },
  ...limitSteps(facts),
];
