import assert from "node:assert/strict";
import { chmodSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { applyPlan, planOf, realFailures } from "../lib/apply.mjs";
import { boardLines, plainLines } from "../lib/board.mjs";
import { expandConfig, readRaw, readStacks } from "../lib/config.mjs";
import { fingerprintOf, signInFrom, toolsFrom } from "../lib/facts.mjs";
import { labelsOf } from "../lib/github-setup.mjs";
import { openMemory } from "../lib/memory.mjs";
import { factoryFileWith } from "../lib/setup.mjs";
import { githubSecrets } from "../lib/secrets.mjs";
import { nextOf, progressOf, stepsOf } from "../lib/steps.mjs";
import { lengthOf, paintWith } from "../lib/terminal.mjs";
import { load } from "../vendor/js-yaml.mjs";

const source = path.resolve(import.meta.dirname, "../..");
const root = mkdtempSync(path.join(tmpdir(), "steps-"));
after(() => rmSync(root, { recursive: true }));
cpSync(path.join(source, "factory.yml"), path.join(root, "factory.yml"));

const PLACES_AND_PROJECTS = /^targets:[\s\S]*?(?=^# -{20})/m;
const untouched = readFileSync(path.join(source, "factory.yml"), "utf8").replace(PLACES_AND_PROJECTS, "targets: {}\n\nprojects: []\n\n");

const memory = openMemory(root);
const answers = load(readFileSync(path.join(source, "factory/tests/answers.yml"), "utf8"));
const raw = { ...readRaw(root), ...answers, agents: { ...answers.agents, bot_login: "shop-bot" } };
const config = expandConfig(raw, readStacks(source));
const tools = toolsFrom("ok\tgit\tgit\t\nok\tgh\tgh\t\nok\tkubectl\tkubectl\t\nnote\thooks\toff\tturn on\n");


const fresh = { root, memory, raw: readRaw(root), draft: {}, confirmed: {}, isCreated: false, tools };

const finished = {
  root, memory, raw, config, tools, draft: {}, isCreated: true, uninstalled: [], hasLicense: true,
  git: { isRepository: true, head: "abc", pushedHead: "abc", branch: "main", hasSavedFactory: true, hasHooks: true, remote: "x" },
  github: {
    login: "ada", problem: "", hasWorkflowRight: true, isThere: true, isPrivate: true, hasRules: true, hasEnvironment: true,
    secrets: new Set(githubSecrets(config).map(({ name }) => name)),
    labels: new Set(labelsOf(config).map(({ name }) => name)),
  },
  bot: { id: 1, slug: "shop-bot", isInstalled: true },
  cluster: { context: "c1", isReached: true, spaces: new Set(["shop"]) },
  hosts: [{ host: "api.shop.example", isKnown: true }],
  mobile: { "shop-mobile": { isLinked: true, hasUpdates: true } },
  confirmed: { context: "c1", "superpowers-codex": true, "superpowers-cursor": true, "mobile-api-shop-mobile": "https://api.shop.example" },
};

const stepOf = (facts, id) => stepsOf(facts).find((step) => step.id === id);

test("a fresh repository starts with the first question and knows what waits for it", () => {
  const steps = stepsOf(fresh);
  assert.equal(nextOf(steps).id, "product");
  assert.deepEqual(stepOf(fresh, "projects").blockedBy.map(({ id }) => id), ["product", "places"]);
});

test("an answer given earlier is done and says what it was", () => {
  const draft = { product: { name: "shop", title: "Corner Shop", package: "org.corner" } };
  const step = stepOf({ ...fresh, draft }, "product");
  assert.equal(step.state, "done");
  assert.match(step.note, /Corner Shop/);
  assert.equal(nextOf(stepsOf({ ...fresh, draft })).id, "repository");
});

test("every part of the setup is checked on its own", () => {
  const broken = {
    "sign-in": { github: { ...finished.github, login: "" } },
    "repository-there": { github: { ...finished.github, isThere: false } },
    labels: { github: { ...finished.github, labels: new Set() } },
    environment: { github: { ...finished.github, hasEnvironment: false } },
    "secret-REPO_PAT": { github: { ...finished.github, secrets: new Set() } },
    bot: { bot: { id: 1, slug: "shop-bot", isInstalled: false } },
    rules: { github: { ...finished.github, hasRules: false } },
    dependencies: { uninstalled: ["shop-ui"] },
    cluster: { cluster: { ...finished.cluster, context: "another" } },
    bootstrap: { cluster: { ...finished.cluster, spaces: new Set() } },
    dns: { hosts: [{ host: "api.shop.example", isKnown: false }] },
    "mobile-link-shop-mobile": { mobile: { "shop-mobile": { isLinked: false, hasUpdates: false } } },
    license: { hasLicense: false },
    commit: { git: { ...finished.git, hasSavedFactory: false } },
    push: { git: { ...finished.git, pushedHead: "older" } },
  };
  for (const [id, change] of Object.entries(broken)) {
    assert.equal(stepOf(finished, id).state, "done", id);
    assert.equal(stepOf({ ...finished, ...change }, id).state, "missing", id);
  }
});

test("a unit without a service at its provider is named", () => {
  assert.match(stepOf(finished, "services-railway").note, /no service for shop-hooks, shop-ui-back-office/);
  assert.equal(stepOf(finished, "services-coolify").state, "done");
});

test("settings count as sent only while they are the ones that were sent", () => {
  const unit = "shop-ai";
  memory.writeFile(`${unit}.env`, "ANTHROPIC_API_KEY=a\n");
  const confirmed = { ...finished.confirmed, [`sent-${unit}`]: fingerprintOf("ANTHROPIC_API_KEY=a\n") };
  assert.equal(stepOf({ ...finished, confirmed }, `settings-${unit}`).state, "done");
  memory.writeFile(`${unit}.env`, "ANTHROPIC_API_KEY=b\n");
  assert.equal(stepOf({ ...finished, confirmed }, `settings-${unit}`).state, "optional");
});

test("rules GitHub sells do not count as work", () => {
  const github = { ...finished.github, hasRules: false, areRulesPaid: true };
  assert.equal(stepOf({ ...finished, github }, "rules").state, "optional");
});

const nothingOnGithub = {
  ...finished.github, isThere: false, hasRules: false, hasEnvironment: false, secrets: new Set(), labels: new Set(),
};

const neverPushed = { ...finished.git, pushedHead: "", remote: "" };

const planWith = (given, github = nothingOnGithub) => {
  const place = mkdtempSync(path.join(root, "given-"));
  writeFileSync(path.join(place, "factory.yml"), readFileSync(path.join(root, "factory.yml"), "utf8"));
  const own = openMemory(place);
  for (const [file, text] of Object.entries(given)) own.writeFile(file, text);
  const facts = { ...finished, git: neverPushed, github, memory: own };
  return { facts, ...planOf(stepsOf(facts)) };
};

const titles = (steps) => steps.map(({ id }) => id);

const recorder = ({ refuses = "" } = {}) => {
  const sent = [];
  const record = (what) => {
    if (what === refuses) throw new Error("refused");
    sent.push(what);
  };
  const run = (command, args) => Boolean(sent.push([command, ...args].join(" ")));
  return { sent, session: { gh: { do: record, send: record }, run, prompt: { tell: () => {} } } };
};

test("the plan holds what needs no person, with the tokens of the files, and leaves the rest", () => {
  const { ready, left } = planWith({ "github.env": "REPO_PAT=release\n", "deploy.env": "EXPO_TOKEN=expo\n" });
  assert.deepEqual(titles(ready), ["repository-there", "labels", "environment", "secret-REPO_PAT", "secret-EXPO_TOKEN", "push", "rules"]);
  assert.ok(titles(left).includes("bot"));
  assert.ok(titles(left).includes("secret-RAILWAY_TOKEN"));
  assert.ok(titles(left).every((id) => !titles(ready).includes(id)));
});

test("the plan says what it does and never shows a token", () => {
  const { ready } = planWith({ "github.env": "REPO_PAT=very-secret\n" });
  const text = ready.map(({ apply }) => apply.what).join("\n");
  assert.match(text, /create octo\/corner-shop, private/);
  assert.match(text, /REPO_PAT/);
  assert.doesNotMatch(text, /very-secret/);
});

test("nothing is planned that waits for a step only a person can do", () => {
  assert.deepEqual(planWith({}, { ...nothingOnGithub, login: "" }).ready, []);
  const uncommitted = { ...finished, github: nothingOnGithub, git: { ...neverPushed, hasSavedFactory: false } };
  assert.deepEqual(titles(planOf(stepsOf(uncommitted)).ready), ["repository-there", "labels", "environment"]);
  const elsewhere = { ...finished, github: nothingOnGithub, git: { ...neverPushed, remote: "https://github.com/someone/else.git" } };
  assert.ok(!titles(planOf(stepsOf(elsewhere)).ready).includes("push"));
  const unpushed = { ...finished, github: { ...finished.github, hasRules: false }, git: { ...finished.git, pushedHead: "older" } };
  assert.deepEqual(planOf(stepsOf(unpushed)).ready, []);
});

test("a finished repository has nothing left to apply", () => {
  assert.deepEqual(planOf(stepsOf(finished)).ready, []);
});

test("the plan runs in order, and a refused step stops only what waits for it", async () => {
  const { facts, ready } = planWith({});
  const good = recorder();
  assert.deepEqual(await applyPlan(ready, { facts, ...good.session }), []);
  assert.equal(good.sent[0], "repository octo/corner-shop");
  assert.deepEqual(good.sent.slice(-2), ["git push --set-upstream origin main", "rules of main"]);

  const bad = recorder({ refuses: "repository octo/corner-shop" });
  const failed = await applyPlan(ready, { facts, ...bad.session });
  assert.deepEqual(failed.map(({ step, problem }) => [step.id, problem])[0], ["repository-there", "refused"]);
  assert.equal(failed.length, ready.length);
  assert.deepEqual(bad.sent, []);

  const late = recorder({ refuses: "environment production" });
  const lateFailed = await applyPlan(ready, { facts, ...late.session });
  assert.deepEqual(lateFailed.map(({ step }) => step.id), ["environment"]);
  assert.equal(late.sent.at(-1), "rules of main");
});

test("rules GitHub turns out to sell do not count as a failure", () => {
  const { facts, ready } = planWith({});
  const failed = ready.filter(({ id }) => ["labels", "rules"].includes(id)).map((step) => ({ step, problem: "refused" }));
  const after = stepsOf({ ...facts, github: { ...nothingOnGithub, areRulesPaid: true } });
  assert.deepEqual(realFailures(failed, after).map(({ step }) => step.id), ["labels"]);
});

test("optional steps are not part of the progress", () => {
  const steps = [{ state: "done" }, { state: "missing" }, { state: "optional" }];
  assert.deepEqual(progressOf(steps), { done: 1, total: 2 });
});

test("the board marks done green and missing red, and stays inside the window", () => {
  const steps = stepsOf({ ...finished, github: { ...finished.github, labels: new Set() } });
  const at = steps.findIndex(({ id }) => id === "labels");
  const lines = boardLines({ name: "Corner Shop", steps, at, height: 20 }, { paint: paintWith(true), width: 80 });
  assert.ok(lines.length <= 18, `${lines.length} lines`);
  assert.ok(lines.every((line) => lengthOf(line) <= 80));
  assert.match(lines.find((line) => line.includes("Labels")), /❯.*\x1b\[31m✗/);
  assert.match(lines.find((line) => line.includes("Repository")), /\x1b\[32m✓/);
});

test("the plain list needs no colour to be read", () => {
  const text = plainLines(stepsOf(fresh)).join("\n");
  assert.match(text, /^✗ Name and package +not answered yet$/m);
  assert.doesNotMatch(text, /\x1b/);
});

test("the sign-in tells a missing right from a missing network", () => {
  const answer = (scopes) => ({ ok: true, text: `HTTP/2.0 200 OK\r\nX-Oauth-Scopes: ${scopes}\r\n\r\n{"login":"ada"}`, problem: "" });
  assert.equal(signInFrom(answer("repo, workflow")).hasWorkflowRight, true);
  assert.equal(signInFrom(answer("repo")).hasWorkflowRight, false);
  assert.match(signInFrom({ ok: false, text: "", problem: "error connecting to api.github.com" }).problem, /connecting/);
});

test("nothing secret is part of what the wizard remembers", () => {
  memory.keep("RAILWAY_TOKEN", "very-secret");
  memory.answer("places", "Deploy to", ["railway"]);
  assert.equal(memory.value("RAILWAY_TOKEN"), "very-secret");
  assert.doesNotMatch(memory.readFile("setup.json"), /very-secret/);
});

test("Railway gets the services it lacks, and factory.yml their ids", async (t) => {
  const place = path.join(root, "whole");
  for (const part of ["factory", "factory.yml", "README.md", "AGENTS.md"]) cpSync(path.join(source, part), path.join(place, part), { recursive: true });
  writeFileSync(path.join(place, "factory.yml"), factoryFileWith(untouched, answers));
  const asked = [];
  const server = createServer(async (request, response) => {
    const { query, variables } = JSON.parse((await request.toArray()).join(""));
    asked.push(query);
    const data = {
      projectToken: { projectId: "p", environmentId: "e" },
      project: { services: { edges: [{ node: { id: "known", name: "shop-hooks" } }] } },
      serviceCreate: { id: `new-${variables.input?.name}` },
      serviceDomainCreate: { domain: "made.up.railway.app" },
    };
    response.end(JSON.stringify({ data }));
  });
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.RAILWAY_API = `http://127.0.0.1:${server.address().port}`;
  const prompt = { tell: () => {}, answered: () => {}, confirm: async () => true, secret: async () => "token" };
  const facts = { ...finished, root: place, memory: openMemory(place) };
  await stepOf(facts, "services-railway").run({ root: place, prompt, memory: facts.memory, facts });
  delete process.env.RAILWAY_API;

  const { projects } = load(readFileSync(path.join(place, "factory.yml"), "utf8"));
  const hooks = projects.find(({ name }) => name === "shop-hooks");
  const [, office] = projects.find(({ name }) => name === "shop-ui").apps;
  assert.deepEqual([hooks.service_id, hooks.url], ["known", "https://made.up.railway.app"]);
  assert.equal(office.service_id, "new-shop-ui-back-office");
  assert.equal(facts.memory.value("RAILWAY_TOKEN"), "token");
  assert.equal(asked.filter((query) => query.includes("serviceCreate")).length, 1);
});

test("a JDK that is there is done, a missing one is downloaded in the version of factory.yml", async () => {
  const withJava = (line) => ({ ...finished, raw: { ...raw, ci: { ...raw.ci, toolchains: { ...raw.ci.toolchains, java: "91" } } }, tools: toolsFrom(line) });
  assert.equal(stepOf(withJava("ok\tjava\tJDK 91, in /jdk\t"), "tool-java"), undefined);

  const bin = mkdtempSync(path.join(root, "bin-"));
  writeFileSync(path.join(bin, "brew"), "#!/bin/sh\n");
  chmodSync(path.join(bin, "brew"), 0o755);
  const earlier = process.env.PATH;
  process.env.PATH = `${bin}:${earlier}`;
  const started = [];
  const step = stepOf(withJava("fail\tjava\tJDK 91 is not installed\tinstall it"), "tool-java");
  await step.run({ prompt: { tell: () => {}, confirm: async () => true }, run: (command, args) => started.push([command, ...args].join(" ")) });
  process.env.PATH = earlier;
  assert.equal(step.state, "missing");
  assert.deepEqual(started, ["brew install --cask temurin@91"]);
});
