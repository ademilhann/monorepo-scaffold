import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { areRequestsBuiltInCi, expandConfig, packsFor, problemsOf, readStacks } from "../lib/config.mjs";
import { DATABASES, PROVIDERS, pluginProblems } from "../lib/plugins.mjs";
import { generatedFiles } from "../lib/render.mjs";
import { requestRulesFiles } from "../lib/request-rules.mjs";
import { openMemory } from "../lib/memory.mjs";
import { placeSteps } from "../lib/steps/places.mjs";
import { askProject } from "../lib/wizard.mjs";
import { manifestOf } from "../plugins/hosts/github/app.mjs";
import { load } from "../vendor/js-yaml.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const stacks = readStacks(root);
const fixture = load(readFileSync(path.join(import.meta.dirname, "fixture.yml"), "utf8"));
const place = mkdtempSync(path.join(tmpdir(), "portals-"));
after(() => rmSync(place, { recursive: true }));
cpSync(path.join(root, "factory.yml"), path.join(place, "factory.yml"));
const WORKFLOW = ".github/workflows/build-request.yml";

const portal = (more = {}) => ({ name: "sf-requests", stack: "requests", path: "code/sf/sf-requests", target: "cluster", ...more });
const helper = (more = {}) => ({ name: "sf-ai", stack: "ai", path: "code/sf/sf-ai", target: "cluster", ...more });
const rawWith = (project, agents = {}) => ({ ...fixture, agents: { ...fixture.agents, ...agents }, projects: [...fixture.projects, project] });
const configWith = (project) => expandConfig(rawWith(project), stacks);
const unitOf = (config, name) => config.units.find((unit) => unit.name === name);

test("a portal answers with Claude and keeps everything in Postgres unless factory.yml says more", () => {
  const usual = unitOf(configWith(portal()), "sf-requests");
  assert.deepEqual([usual.model, usual.database], ["claude", "postgres"]);
  const own = unitOf(configWith(helper({ model: "ollama", database: "sqlite" })), "sf-ai");
  assert.deepEqual([own.model, own.database], ["ollama", "sqlite"]);
});

test("a wrong choice is named with the right ones", () => {
  const problems = (project, agents) => problemsOf(rawWith(project, agents), stacks).join("\n");
  assert.equal(problems(portal({ model: "openai", database: "mysql" })), "");
  assert.match(problems(helper({ model: "eliza" })), /model must be one of .*claude/);
  assert.match(problems(helper({ database: "paper" })), /database must be one of .*postgres/);
  assert.match(problems({ name: "sf-more", stack: "go", path: "code/sf/sf-more", database: "mysql" }), /has no database to choose/);
  assert.match(problems(portal({ model: "gemini" }), { ci_runner: "none" }), /agents.ci_runner must not be none/);
  assert.equal(problems(portal(), { ci_runner: "none" }), "");
  assert.equal(problems(helper({ model: "gemini" }), { ci_runner: "none" }), "");
});

test("only a portal whose model writes no code itself brings the workflow and its right", () => {
  const cases = [[portal(), false], [helper({ model: "openai" }), false], [portal({ model: "openai" }), true], [portal({ model: "ollama" }), true]];
  for (const [project, isBuilt] of cases) {
    const config = configWith(project);
    assert.equal(areRequestsBuiltInCi(config), isBuilt);
    assert.equal(WORKFLOW in generatedFiles(root, config), isBuilt);
    assert.equal(manifestOf(config, "http://localhost:1/").default_permissions.actions, isBuilt ? "write" : undefined);
  }
});

test("the workflow may not write, and the portal can find its runs", () => {
  const workflow = load(generatedFiles(root, configWith(portal({ model: "openai" })))[WORKFLOW]);
  assert.equal(workflow["run-name"], "Request ${{ inputs.session }}");
  assert.deepEqual(Object.keys(workflow.on.workflow_dispatch.inputs), ["session", "order", "previous"]);
  assert.deepEqual(workflow.jobs.build.permissions, { contents: "read", actions: "read", "id-token": "write" });
  const { steps } = workflow.jobs.build;
  assert.equal(steps[0].with["persist-credentials"], false);
  assert.equal(steps.at(-1).with.name, "request-result");
  const installed = steps.filter(({ uses }) => uses?.endsWith("setup-toolchain")).map(({ with: { path: place } }) => place);
  assert.ok(installed.includes("code/sf/sf-ui") && !installed.includes("code/sf/sf-requests"));
  for (const { run = "" } of steps) assert.doesNotMatch(run, /\$\{\{/);
});

test("the tests of the portal start the database it uses", () => {
  const text = requestRulesFiles(configWith(portal({ database: "mysql" }))).find(([file]) => file.endsWith("database.env"))[1];
  assert.match(text, /^DATABASE=mysql$/m);
  const pipelineOf = (database) => {
    const raw = rawWith(portal({ database }));
    return JSON.stringify(load(generatedFiles(root, expandConfig({ ...raw, repository: { ...raw.repository, host: "gitlab" } }, stacks))[".gitlab-ci.yml"]));
  };
  assert.match(pipelineOf("mysql"), /mysql:9/);
  assert.doesNotMatch(pipelineOf("sqlite"), /mysql:9|postgres:18/);
  assert.match(pipelineOf("sqlite"), /"TEST_DATABASE_URL":"sqlite:"/);
});

test("the Postgres skills come only with a portal on Postgres", () => {
  assert.ok(packsFor([portal()]).includes("postgres"));
  assert.equal(packsFor([portal({ database: "mysql" })]).includes("postgres"), false);
});

const askedBy = async (project) => {
  const memory = openMemory(place);
  const facts = { config: configWith(project), memory, isCreated: true, confirmed: {}, host: { secrets: new Set() }, bot: {}, cluster: { spaces: new Set() }, hosts: [], mobile: {} };
  const asked = new Map();
  const answer = async (name, { help }) => (asked.set(name, help), name.includes("URL") ? "typed" : "");
  const prompt = { tell: () => {}, answered: () => {}, ask: answer, secret: answer, confirm: async () => false };
  await placeSteps(facts).find(({ id }) => id === `settings-${project.name}`).run({ prompt, memory });
  return { asked, sent: memory.readFile(`${project.name}.env`) };
};

test("make init-doctor asks for the key and the address that belong to the choice", async () => {
  const { asked, sent } = await askedBy(helper({ model: "ollama", database: "mysql" }));
  assert.deepEqual([...asked.keys()], ["AI_URL", "AI_MODEL", "OLLAMA_API_KEY", "DATABASE_URL"]);
  assert.match(asked.get("DATABASE_URL"), /mysql:\/\/user/);
  assert.equal(sent, "AI_PROVIDER=ollama\nAI_URL=typed\nDATABASE_URL=typed\n");
});

const answering = (answers) => {
  const offered = {};
  const isNamed = (question) => Object.keys(answers).find((part) => question.includes(part));
  return {
    offered,
    section: () => {},
    tell: () => {},
    ask: async (question, { fallback = "" } = {}) => fallback,
    confirm: async (question, fallback) => fallback,
    chooseOne: async (question, options, fallback) => {
      offered[question] = options.map(({ value }) => value);
      return answers[isNamed(question)] ?? fallback;
    },
  };
};

const known = { product: { name: "shop" }, targets: {}, projects: [] };

test("the wizard offers every model and database, the usual one first, and writes only what differs", async () => {
  const usual = answering({});
  const plain = await askProject(usual, { ...known, runner: "codex" }, "requests");
  assert.equal("model" in plain || "database" in plain, false);
  const [models, databases] = Object.values(usual.offered);
  assert.deepEqual([models[0], models.length], ["claude", PROVIDERS.length]);
  assert.deepEqual([databases[0], databases.length], ["postgres", DATABASES.length]);
  const own = await askProject(answering({ Model: "gemini", Database: "sqlite" }), { ...known, runner: "codex" }, "ai");
  assert.deepEqual([own.model, own.database], ["gemini", "sqlite"]);
});

test("without an agent in CI only the model that builds itself is left, and nobody is asked", async () => {
  const prompt = answering({});
  await askProject(prompt, { ...known, runner: "none" }, "requests");
  assert.equal(Object.keys(prompt.offered).some((question) => question.startsWith("Model")), false);
});

test("a half-written provider or database is refused", () => {
  const broken = [{ ...DATABASES[0], address: {} }, { ...PROVIDERS[0], values: [{ name: "lower" }] }];
  assert.equal(pluginProblems(broken).length, 2);
});
