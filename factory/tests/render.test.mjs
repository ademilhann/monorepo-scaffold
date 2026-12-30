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
  rmSync(path.join(root, "k8s/sf/sf-api/service.yml"));
  const drift = driftOf(root, configWith({ agents: { tools: [], ci_runner: "none" } })).join("\n");
  assert.match(drift, /make\/projects.mk does not match/);
  assert.match(drift, /agent.yml is no longer generated/);
  assert.match(drift, /sf-api\/service.yml is missing/);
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
  const file = "k8s/sf/sf-api/deployment.yml";
  writeFileSync(path.join(root, file), "mine");
  syncFiles(root, configWith());
  assert.equal(read(file), "mine");
  assert.deepEqual(driftOf(root, configWith()), []);
});

test("the project table is filled in and the text around it stays", () => {
  syncFiles(root, configWith());
  assert.match(read("AGENTS.md"), /^before\n/);
  assert.match(read("AGENTS.md"), /\| `sf-api` \| `code\/sf\/sf-api` \|/);
  assert.match(read("AGENTS.md"), /after\n$/);
});

test("each coding agent gets the same roles in its own format", () => {
  syncFiles(root, configWith({ agents: { tools: ["claude", "codex", "cursor", "gemini"], ci_runner: "codex" } }));
  assert.match(read(".claude/agents/planner.md"), /^---\nname: "planner"/);
  assert.match(read(".codex/agents/planner.toml"), /^name = "planner"/);
  assert.match(read(".cursor/agents/sf-api-reviewer.md"), /readonly: true/);
  assert.match(read(".codex/agents/sf-api-reviewer.toml"), /code\/sf\/sf-api/);
  assert.match(read(".gemini/agents/planner.md"), /^---\nname: "planner"[^]*\ntools: \[.*"write_file","replace"\]/);
  assert.doesNotMatch(read(".gemini/agents/sf-api-reviewer.md"), /"write_file"/);
});

test("gemini reads the same rules and runs the same guards", () => {
  syncFiles(root, configWith({ agents: { tools: ["gemini"], ci_runner: "gemini" } }));
  const { context, hooks } = JSON.parse(read(".gemini/settings.json"));
  assert.deepEqual(context.fileName, ["AGENTS.md"]);
  const guardsOf = (tool) => hooks.BeforeTool.filter(({ matcher }) => new RegExp(matcher).test(tool)).flatMap((group) => group.hooks.map(({ command }) => /[\w-]+\.sh/.exec(command)[0]));
  assert.deepEqual(guardsOf("run_shell_command"), ["secret-scan.sh", "guard-command.sh"]);
  assert.deepEqual(guardsOf("write_file"), ["protect-files.sh"]);
  assert.deepEqual(guardsOf("replace"), ["protect-files.sh"]);
  assert.match(hooks.SessionStart[0].hooks[0].command, /start-skill\.sh" \.agents\/skills$/);
  assert.match(read(".github/workflows/agent.yml"), /@gemini/);
  assert.match(read(".github/workflows/agent.yml"), /GEMINI_API_KEY/);
});

test("the conversations with an agent are kept as long as the factory says", () => {
  const kept = (agents) => {
    syncFiles(root, configWith({ agents: { tools: ["claude", "gemini"], ci_runner: "none", ...agents } }));
    return [JSON.parse(read(".claude/settings.json")).cleanupPeriodDays, JSON.parse(read(".gemini/settings.json")).general.sessionRetention.maxAge];
  };
  assert.deepEqual(kept({}), [180, "180d"]);
  assert.deepEqual(kept({ history_days: 14 }), [14, "14d"]);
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

test("an agent with a tool of its own is handed over to a session with that tool", () => {
  const roles = { security: { tool: "codex", model: "deep" }, architect: { enabled: false } };
  const agents = { tools: ["claude", "codex"], ci_runner: "claude" };
  syncFiles(root, configWith({ agents: { ...agents, roles } }));
  const handedOver = read(".claude/agents/security.md");
  assert.match(handedOver, /bash scripts\/agent\/role\.sh security/);
  assert.match(handedOver, /with codex and the model deep/);
  assert.match(read(".codex/agents/security.toml"), /^model = "deep"$/m);
  assert.match(read(".codex/agents/security.toml"), /the way an attacker would/);
  assert.ok(!has(".claude/agents/architect.md"));
  syncFiles(root, configWith({ agents }));
  assert.match(read(".claude/agents/security.md"), /the way an attacker would/);
});
