import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { applyPlan, planOf } from "../lib/apply.mjs";
import { expandConfig, readRaw, readStacks } from "../lib/config.mjs";
import { openMemory } from "../lib/memory.mjs";
import { hostSteps } from "../lib/steps/host.mjs";
import { protectionsOf, settingsOf } from "../plugins/hosts/gitlab/rules.mjs";

const { createRepository, gitEnvironment, read, sendRules, sendSecret } = await import("../plugins/hosts/gitlab/setup.mjs");
const source = path.resolve(import.meta.dirname, "../..");
const root = mkdtempSync(path.join(tmpdir(), "gitlab-"));
after(() => rmSync(root, { recursive: true }));

const PROJECT = "/projects/teams%2Fshop";

const startGitlab = async (t, state = {}) => {
  const gitlab = { hooks: [], variables: [], labels: [], protected_branches: [], project: undefined, sent: [], ...state };
  const answers = {
    "GET /user": () => ({ username: "ada" }),
    "GET /groups/teams": () => ({ id: 9 }),
    [`GET ${PROJECT}`]: () => gitlab.project,
    "POST /projects": (body) => (gitlab.project = { id: 5, visibility: body.visibility }),
    [`PUT ${PROJECT}`]: (body) => Object.assign(gitlab.project, body),
    [`POST ${PROJECT}/triggers`]: () => ({ token: "made-up" }),
    [`POST ${PROJECT}/variables`]: (body) => gitlab.variables.push(body),
    [`POST ${PROJECT}/labels`]: (body) => gitlab.labels.push(body),
    [`POST ${PROJECT}/hooks`]: (body) => gitlab.hooks.push({ id: gitlab.hooks.length + 1, ...body }),
    [`POST ${PROJECT}/protected_branches`]: ({ name, push_access_level: push, merge_access_level: merge }) =>
      gitlab.protected_branches.push({ name, allow_force_push: false, push_access_levels: [{ access_level: push }], merge_access_levels: [{ access_level: merge }] }),
  };
  const server = createServer(async (request, response) => {
    const body = JSON.parse((await request.toArray()).join("") || "{}");
    const [place] = request.url.replace("/api/v4", "").split("?");
    if (request.headers["private-token"] !== "right") return response.writeHead(401).end("{}");
    if (request.method !== "GET") gitlab.sent.push([`${request.method} ${place.replace(PROJECT, "")}`, body]);
    const list = place.startsWith(`${PROJECT}/`) && request.method === "GET" ? gitlab[place.slice(PROJECT.length + 1)] : undefined;
    const answer = list ?? (request.method === "DELETE" ? {} : answers[`${request.method} ${place}`]?.(body));
    return answer === undefined ? response.writeHead(404).end("{}") : response.end(JSON.stringify(answer));
  });
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return Object.assign(gitlab, { address: `http://127.0.0.1:${server.address().port}` });
};

const sessionFor = async (address, { token = "right" } = {}) => {
  const place = mkdtempSync(path.join(root, "one-"));
  cpSync(path.join(source, "factory.yml"), path.join(place, "factory.yml"));
  const base = readRaw(place);
  const raw = {
    ...base,
    product: { name: "shop", title: "Shop", package: "com.shop" },
    repository: { owner: "teams", name: "shop", host: "gitlab", address },
    agents: { tools: ["claude"], ci_runner: "claude" },
    projects: [{ name: "shop-api", stack: "go", path: "code/shop/shop-api" }],
  };
  writeFileSync(path.join(place, "factory.yml"), JSON.stringify(raw));
  const memory = openMemory(place);
  memory.writeFile("gitlab.env", `GITLAB_TOKEN=${token}\n`);
  const config = expandConfig(raw, readStacks(source));
  const said = [];
  return { said, memory, prompt: { done: (text) => said.push(text), tell: () => {} }, facts: { root: place, raw, config, memory, isCreated: true, tools: [], host: await read(config, memory) } };
};

const withState = (steps) => {
  const known = new Map();
  return steps.map(({ status, ...step }) => {
    const whole = { needs: [], ...step, ...status() };
    known.set(step.id, whole);
    return { ...whole, blockedBy: whole.needs.map((id) => known.get(id)).filter((need) => need && need.state === "missing") };
  });
};

const planFor = ({ facts }) => planOf(withState(hostSteps(facts))).ready;

test("one token sets a whole project up, and then there is nothing left to do", async (t) => {
  const gitlab = await startGitlab(t);
  const session = await sessionFor(gitlab.address);
  assert.deepEqual(await applyPlan(planFor(session), session), []);
  await sendRules(session);
  assert.equal(gitlab.project.visibility, "private");
  assert.deepEqual(gitlab.variables.map(({ key }) => key), ["GITLAB_TOKEN"]);

  const host = await read(session.facts.config, session.memory);
  assert.deepEqual([host.login, host.openSettings, host.hasEvents, host.hasRules, host.doRulesDiffer], ["ada", [], true, true, false]);
  assert.deepEqual(planFor({ facts: { ...session.facts, host } }), []);
});

test("the address of the webhook hides the token that starts the pipeline", async (t) => {
  const gitlab = await startGitlab(t);
  const session = await sessionFor(gitlab.address);
  await applyPlan(planFor(session), session);
  const [hook] = gitlab.hooks;
  assert.equal(hook.url, `${gitlab.address}/api/v4/projects/5/ref/main/trigger/pipeline?token={trigger}`);
  assert.deepEqual(hook.url_variables, [{ key: "trigger", value: "made-up" }]);
  assert.deepEqual([hook.merge_requests_events, hook.deployment_events, hook.push_events], [true, true, false]);
});

test("a merge request can read the key of the agent, but no token that releases", async (t) => {
  const gitlab = await startGitlab(t, { project: { id: 5, visibility: "private" } });
  const session = await sessionFor(gitlab.address);
  for (const name of ["GITLAB_TOKEN", "COOLIFY_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"]) await sendSecret(session, name, "aaaaaaaaaa");
  await sendSecret(session, "KUBECONFIG", "two\nlines $HOME");
  assert.deepEqual(
    gitlab.variables.map(({ key, protected: isProtected, masked, raw }) => [key, isProtected, masked, raw]),
    [["GITLAB_TOKEN", true, true, true], ["COOLIFY_TOKEN", true, true, true], ["CLAUDE_CODE_OAUTH_TOKEN", false, true, true], ["KUBECONFIG", true, false, true]],
  );
});

test("a rule somebody loosened is put back", async (t) => {
  const loose = { name: "main", allow_force_push: true, push_access_levels: [{ access_level: 40 }], merge_access_levels: [{ access_level: 40 }] };
  const gitlab = await startGitlab(t, { project: { id: 5, visibility: "private", ...settingsOf() }, protected_branches: [loose] });
  const session = await sessionFor(gitlab.address);
  assert.deepEqual([session.facts.host.hasRules, session.facts.host.doRulesDiffer], [true, true]);
  await sendRules(session);
  assert.deepEqual(gitlab.sent.map(([what]) => what), ["DELETE /protected_branches/main", "POST /protected_branches", "POST /protected_branches"]);
  assert.deepEqual(protectionsOf(session.facts.config).map(({ name, push }) => [name, push]), [["main", 0], ["release-*", 40]]);
});

test("a refused token, a missing one and an unreachable server are told apart", async (t) => {
  const gitlab = await startGitlab(t);
  const problemWith = async (...args) => hostSteps((await sessionFor(...args)).facts)[0].status();
  assert.match((await problemWith(gitlab.address, { token: "wrong" })).note, /refused GITLAB_TOKEN/);
  assert.match((await problemWith(gitlab.address, { token: "" })).note, /not in gitlab\.env yet/);
  assert.match((await problemWith("http://127.0.0.1:9")).note, /cannot be reached/);
});

test("a group that is not there is named before anything is created", async (t) => {
  const gitlab = await startGitlab(t);
  const session = await sessionFor(gitlab.address);
  const { config } = session.facts;
  const elsewhere = { ...session, facts: { ...session.facts, config: { ...config, repository: { ...config.repository, owner: "nobody" } } } };
  await assert.rejects(createRepository(elsewhere, "private"), /there is no group nobody/);
  assert.deepEqual(gitlab.sent, []);
});

test("git signs in to this server only, and without a question", async () => {
  const session = await sessionFor("http://127.0.0.1:9");
  const environment = gitEnvironment(session.facts.config, session.memory);
  assert.equal(environment.GIT_CONFIG_KEY_0, "http.http://127.0.0.1:9/.extraHeader");
  assert.equal(Buffer.from(environment.GIT_CONFIG_VALUE_0.split(" ").at(-1), "base64").toString(), "oauth2:right");
});

test("what GitLab cannot do is said, and is no work left to do", async (t) => {
  const gitlab = await startGitlab(t);
  const { facts } = await sessionFor(gitlab.address);
  const limits = withState(hostSteps(facts)).filter(({ isOutOfReach }) => isOutOfReach);
  assert.deepEqual(limits.map(({ id, state }) => [id, state]), [["limit-agent-work", "optional"], ["limit-updates", "optional"]]);
});
