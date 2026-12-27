import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { expandConfig, readStacks } from "../lib/config.mjs";
import { driftOf, syncFiles } from "../lib/render.mjs";
import { load } from "../vendor/js-yaml.mjs";

const source = path.resolve(import.meta.dirname, "../..");
const fixture = load(readFileSync(path.join(import.meta.dirname, "fixture.yml"), "utf8"));
const stacks = readStacks(source);
const configWith = (over = {}) => expandConfig({ ...fixture, ...over }, stacks);

let root;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "factory-"));
  cpSync(path.join(source, "factory"), path.join(root, "factory"), { recursive: true });
  writeFileSync(path.join(root, "AGENTS.md"), "before\n<!-- factory:projects -->\nold\n<!-- factory:end -->\nafter\n");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const read = (file) => readFileSync(path.join(root, file), "utf8");
const has = (file) => existsSync(path.join(root, file));

test("after a sync nothing drifts", () => {
  syncFiles(root, configWith());
  assert.deepEqual(driftOf(root, configWith()), []);
});

test("every generated workflow is valid YAML without a leftover token", () => {
  const { written } = syncFiles(root, configWith());
  for (const file of written.filter((name) => name.endsWith(".yml"))) {
    load(read(file));
    assert.doesNotMatch(read(file), /%%|^#%/m, file);
  }
});

test("an edited, a stale and a missing file are drift", () => {
  syncFiles(root, configWith());
  writeFileSync(path.join(root, "make/projects.mk"), "edited");
  rmSync(path.join(root, "k8s/ms/ms-api/service.yml"));
  const drift = driftOf(root, configWith({ agents: { tools: [], ci_runner: "none" } })).join("\n");
  assert.match(drift, /make\/projects.mk does not match/);
  assert.match(drift, /agent.yml is no longer generated/);
  assert.match(drift, /ms-api\/service.yml is missing/);
});

test("a file that is no longer needed is removed", () => {
  syncFiles(root, configWith());
  assert.ok(has(".github/workflows/agent.yml"));
  syncFiles(root, configWith({ agents: { tools: ["cursor"], ci_runner: "none" } }));
  assert.ok(!has(".github/workflows/agent.yml"));
  assert.ok(!has(".claude/settings.json"));
  assert.ok(has(".cursor/hooks.json"));
});

test("an action pin raised by a bot is kept and is no drift", () => {
  syncFiles(root, configWith());
  const file = ".github/workflows/pr-check.yml";
  const raised = read(file).replace(/actions\/checkout@\S+ # \S+/g, `actions/checkout@${"a".repeat(40)} # v9.0.0`);
  writeFileSync(path.join(root, file), raised);
  assert.deepEqual(driftOf(root, configWith()), []);
  syncFiles(root, configWith());
  assert.equal(read(file), raised);
});

test("a manifest is written once and then belongs to the project", () => {
  syncFiles(root, configWith());
  const file = "k8s/ms/ms-api/deployment.yml";
  writeFileSync(path.join(root, file), "mine");
  syncFiles(root, configWith());
  assert.equal(read(file), "mine");
  assert.deepEqual(driftOf(root, configWith()), []);
});

test("the project table is filled in and the text around it stays", () => {
  syncFiles(root, configWith());
  assert.match(read("AGENTS.md"), /^before\n/);
  assert.match(read("AGENTS.md"), /\| `ms-api` \| `code\/ms\/ms-api` \|/);
  assert.match(read("AGENTS.md"), /after\n$/);
});

test("each coding agent gets the same roles in its own format", () => {
  syncFiles(root, configWith({ agents: { tools: ["claude", "codex", "cursor"], ci_runner: "codex" } }));
  assert.match(read(".claude/agents/planner.md"), /^---\nname: "planner"/);
  assert.match(read(".codex/agents/planner.toml"), /^name = "planner"/);
  assert.match(read(".cursor/agents/ms-api-reviewer.md"), /readonly: true/);
  assert.match(read(".codex/agents/ms-api-reviewer.toml"), /code\/ms\/ms-api/);
});

test("without a mobile project there is no mobile workflow", () => {
  syncFiles(root, configWith({ projects: fixture.projects.filter((project) => project.stack !== "expo") }));
  assert.ok(!has(".github/workflows/mobile.yml"));
  assert.doesNotMatch(read(".github/workflows/release-on-approve.yml"), /mobile\.yml/);
});

test("without a project the checks still render", () => {
  syncFiles(root, configWith({ projects: [], targets: {} }));
  assert.ok(has(".github/workflows/pr-check.yml"));
  assert.ok(!has(".github/workflows/release-on-approve.yml"));
});

test("the dependency bot gets its file only when it is on, and loses it when it is turned off", () => {
  const withBot = (enabled) =>
    configWith({ ci: { ...fixture.ci, dependabot: { ...fixture.ci.dependabot, enabled } } });
  syncFiles(root, withBot(true));
  assert.equal(has(".github/dependabot.yml"), true);
  syncFiles(root, withBot(false));
  assert.equal(has(".github/dependabot.yml"), false);
});
