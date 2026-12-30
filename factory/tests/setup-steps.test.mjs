import assert from "node:assert/strict";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { applyPlan, planLines, planOf, realFailures } from "../lib/apply.mjs";
import { boardLines, plainLines } from "../lib/board.mjs";
import { expandConfig, readRaw, readStacks } from "../lib/config.mjs";
import { fingerprintOf, toolsFrom } from "../lib/facts.mjs";
import { labelStatesOf, labelsOf } from "../lib/labels.mjs";
import { openMemory } from "../lib/memory.mjs";
import { factoryFileWith } from "../lib/setup.mjs";
import { hostSecrets, leftoverSecrets } from "../lib/secrets.mjs";
import { automaticOf, nextOf, progressOf, stepsOf } from "../lib/steps.mjs";
import { lengthOf, paintWith } from "../lib/terminal.mjs";
import { doRulesDiffer, rulesetOf } from "../plugins/hosts/github/rules.mjs";
import { load } from "../vendor/js-yaml.mjs";

const { actionsFrom, signInFrom } = await import("../plugins/hosts/github/setup.mjs");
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
  host: {
    login: "ada", problem: "", hasWorkflowRight: true, isThere: true, isPrivate: true, hasRules: true, hasEnvironment: true, actions: { isKnown: true, isOn: true },
    secrets: new Set(hostSecrets(config).map(({ name }) => name)),
    labels: labelStatesOf(labelsOf(config)),
  },
  bot: { id: 1, slug: "shop-bot", isInstalled: true },
  cluster: { context: "c1", isReached: true, spaces: new Set(["shop"]) },
  hosts: [{ host: "api.shop.example", isKnown: true }],
  mobile: { "shop-mobile": { isLinked: true, hasUpdates: true } },
  confirmed: { context: "c1", "codex-hooks": true, "mobile-api-shop-mobile": "https://api.shop.example" },
};

const stepOf = (facts, id) => stepsOf(facts).find((step) => step.id === id);

test("a fresh repository starts with the first question and knows what waits for it", () => {
  const steps = stepsOf(fresh);
  assert.equal(nextOf(steps).id, "way");
  assert.deepEqual(stepOf(fresh, "projects").blockedBy.map(({ id }) => id), ["product", "agents", "places"]);
});

test("an answer given earlier is done and says what it was", () => {
  const draft = { way: "all", product: { name: "shop", title: "Corner Shop", package: "org.corner" } };
  const step = stepOf({ ...fresh, draft }, "product");
  assert.equal(step.state, "done");
  assert.match(step.note, /Corner Shop/);
  assert.equal(nextOf(stepsOf({ ...fresh, draft })).id, "repository");
});

test("every part of the setup is checked on its own", () => {
  const broken = {
    "sign-in": { host: { ...finished.host, login: "" } },
    "repository-there": { host: { ...finished.host, isThere: false } },
    labels: { host: { ...finished.host, labels: new Map() } },
    environment: { host: { ...finished.host, hasEnvironment: false } },
    actions: { host: { ...finished.host, actions: { isKnown: true, isOn: false } } },
    "secret-REPO_PAT": { host: { ...finished.host, secrets: new Set() } },
    bot: { bot: { id: 1, slug: "shop-bot", isInstalled: false } },
    rules: { host: { ...finished.host, hasRules: false } },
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

const answering = (answers) => ({ tell: () => {}, say: () => {}, ask: async (question, { fallback } = {}) => answers[question] ?? fallback, chooseOne: async (question) => answers[question] });

test("the commit step lists what changed and commits everything", async () => {
  const place = mkdtempSync(path.join(root, "commit-"));
  const ran = [];
  const run = (command, args) => Boolean(ran.push([command, ...args].join(" ")));
  await stepOf(finished, "commit").run({ facts: finished, root: place, run, prompt: answering({ "What did you change?": "Begin.", "What kind of change is it?": "chore" }) });
  assert.deepEqual(ran, ["git add --all", "git commit --quiet --message chore: begin"]);
});

test("the license step writes the chosen license for its owner", async () => {
  const place = mkdtempSync(path.join(root, "license-"));
  mkdirSync(path.join(place, "factory"));
  writeFileSync(path.join(place, "factory/LICENSE"), "MIT License\n\nCopyright (c) 2025 Somebody\n");
  const { run } = stepOf({ ...finished, hasLicense: false }, "license");
  await run({ facts: finished, memory, root: place, prompt: answering({ "License of your product": "mit", "Owner of the rights": "Corner Ltd" }) });
  assert.match(readFileSync(path.join(place, "LICENSE"), "utf8"), /^MIT License\n\nCopyright \(c\) \d{4} Corner Ltd\n$/);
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
  const host = { ...finished.host, hasRules: false, areRulesPaid: true };
  assert.equal(stepOf({ ...finished, host }, "rules").state, "optional");
});

const nothingOnGithub = {
  ...finished.host, isThere: false, hasRules: false, hasEnvironment: false, actions: { isKnown: true, isOn: false }, secrets: new Set(), labels: new Map(),
};

const neverPushed = { ...finished.git, pushedHead: "", remote: "" };

const planWith = (given, host = nothingOnGithub) => {
  const place = mkdtempSync(path.join(root, "given-"));
  writeFileSync(path.join(place, "factory.yml"), readFileSync(path.join(root, "factory.yml"), "utf8"));
  const own = openMemory(place);
  for (const [file, text] of Object.entries(given)) own.writeFile(file, text);
  const facts = { ...finished, git: neverPushed, host, memory: own };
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
  assert.deepEqual(titles(ready), ["repository-there", "labels", "actions", "environment", "secret-REPO_PAT", "secret-EXPO_TOKEN", "push", "rules"]);
  assert.ok(titles(left).includes("bot"));
  assert.ok(titles(left).includes("secret-RAILWAY_TOKEN"));
  assert.ok(titles(left).every((id) => !titles(ready).includes(id)));
});

test("what needs no answer starts by itself, once, and only when its turn has come", () => {
  const host = { ...finished.host, hasEnvironment: false, labels: new Map(), actions: { isKnown: true, isOn: false } };
  const tried = new Set();
  const alone = [];
  for (let step = automaticOf(stepsOf({ ...finished, host }), tried); step; step = automaticOf(stepsOf({ ...finished, host }), tried)) {
    alone.push(step.id);
    tried.add(step.id);
  }
  assert.deepEqual(alone, ["labels", "actions", "environment"]);
  assert.equal(automaticOf(stepsOf({ ...finished, host: { ...host, isThere: false } }), new Set()), undefined);
});

test("GitHub Actions count as off when they are off, or may not use the actions the workflows need", () => {
  assert.deepEqual(actionsFrom({ ok: true, text: "true\tall" }), { isKnown: true, isOn: true });
  assert.deepEqual(actionsFrom({ ok: true, text: "false\tall" }), { isKnown: true, isOn: false });
  assert.deepEqual(actionsFrom({ ok: true, text: "true\tlocal_only" }), { isKnown: true, isOn: false });
  assert.deepEqual(actionsFrom({ ok: false, text: "" }), { isKnown: false, isOn: false });
});

test("only a chosen agent brings a step of its own", () => {
  const only = (names) => ({ ...finished, config: { ...config, agents: { ...config.agents, tools: names } } });
  assert.ok(stepOf(only(["claude", "codex"]), "codex-hooks"));
  assert.equal(stepOf(only(["claude"]), "codex-hooks"), undefined);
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
  const uncommitted = { ...finished, host: nothingOnGithub, git: { ...neverPushed, hasSavedFactory: false } };
  assert.deepEqual(titles(planOf(stepsOf(uncommitted)).ready), ["repository-there", "labels", "actions", "environment"]);
  const elsewhere = { ...finished, host: nothingOnGithub, git: { ...neverPushed, remote: "https://github.com/someone/else.git" } };
  assert.ok(!titles(planOf(stepsOf(elsewhere)).ready).includes("push"));
  const unpushed = { ...finished, host: { ...finished.host, hasRules: false }, git: { ...finished.git, pushedHead: "older" } };
  assert.deepEqual(planOf(stepsOf(unpushed)).ready, []);
});

test("a finished repository has nothing left to apply", () => {
  assert.deepEqual(planOf(stepsOf(finished)).ready, []);
});

test("what was changed by hand on GitHub is changed back", () => {
  const labels = new Map([...finished.host.labels, ["risk:high", "ffffff mine"]]);
  const { ready } = planOf(stepsOf({ ...finished, host: { ...finished.host, labels, doRulesDiffer: true } }));
  assert.deepEqual(ready.map(({ id, apply }) => [id, apply.kind]), [["labels", "change"], ["rules", "change"]]);
  assert.match(ready[0].apply.what, /^labels risk:high$/);
});

test("rules differ when a check is missing, not when GitHub adds a field", () => {
  const rules = structuredClone(rulesetOf(config));
  assert.equal(doRulesDiffer(config, { ...rules, id: 7, source: "octo/corner-shop" }), false);
  rules.rules.at(-1).parameters.required_status_checks.pop();
  assert.equal(doRulesDiffer(config, rules), true);
});

test("services are planned with their token, and the push waits for the commit they need", async () => {
  const { ready, left } = planWith({ "deploy.env": "RAILWAY_TOKEN=rail\n" });
  assert.ok(titles(ready).includes("services-railway"));
  assert.ok(titles(left).includes("push"));
  assert.ok(titles(left).includes("rules"));
});

test("the push waits when generated files are about to change", () => {
  const facts = { ...finished, git: neverPushed, host: nothingOnGithub };
  assert.ok(!titles(planOf(stepsOf(facts), { hasFileChanges: true }).ready).includes("push"));
});

test("a secret nothing needs any more is named and left alone", () => {
  const known = new Set([...finished.host.secrets, "CURSOR_API_KEY", "SOMETHING_OF_MINE"]);
  const leftovers = leftoverSecrets(config, known);
  assert.deepEqual(leftovers, ["CURSOR_API_KEY"]);
  const lines = planLines({ files: [{ kind: "remove", file: "a.yml" }], ready: [], unsupported: [{ title: "Protect main", note: "paid" }], leftovers });
  assert.deepEqual(lines.filter((line) => line.startsWith("  ")), ["  - a.yml", "  ! Protect main: paid", "  ? CURSOR_API_KEY"]);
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
  const after = stepsOf({ ...facts, host: { ...nothingOnGithub, areRulesPaid: true } });
  assert.deepEqual(realFailures(failed, after).map(({ step }) => step.id), ["labels"]);
});

test("optional steps are not part of the progress", () => {
  const steps = [{ state: "done" }, { state: "missing" }, { state: "optional" }];
  assert.deepEqual(progressOf(steps), { done: 1, total: 2 });
});

test("the board marks done green and missing red, and stays inside the window", () => {
  const steps = stepsOf({ ...finished, host: { ...finished.host, labels: new Map() } });
  const at = steps.findIndex(({ id }) => id === "labels");
  const lines = boardLines({ name: "Corner Shop", steps, at, height: 20 }, { paint: paintWith(true), width: 80 });
  assert.ok(lines.length <= 18, `${lines.length} lines`);
  assert.ok(lines.every((line) => lengthOf(line) <= 80));
  assert.match(lines.find((line) => line.includes("Labels")), /❯.*\x1b\[31m✗/);
  assert.match(lines.find((line) => line.includes("Repository")), /\x1b\[32m✓/);
});

test("the plain list needs no colour to be read", () => {
  const text = plainLines(stepsOf(fresh)).join("\n");
  assert.match(text, /^✗ How to set it up +not answered yet$/m);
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
  process.env.PATH = [bin, earlier].join(path.delimiter);
  const started = [];
  const step = stepOf(withJava("fail\tjava\tJDK 91 is not installed\tinstall it"), "tool-java");
  await step.run({ prompt: { tell: () => {}, confirm: async () => true }, run: (command, args) => started.push([command, ...args].join(" ")) });
  process.env.PATH = earlier;
  assert.equal(step.state, "missing");
  assert.deepEqual(started, ["brew install --cask temurin@91"]);
});
